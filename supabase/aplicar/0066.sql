-- Cópia de supabase/migrations/0066_avisos_cancelamento_conclusao.sql para o banco remoto (Etapa 4 do plano comercial).
--   Aplicar SÓ com autorização do usuário, ANTES do front e do outbox-worker (que não muda):
--     supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0066.sql
--   Nenhum dado de cliente muda; os dois avisos começam DESLIGADOS em todas as barbearias. Reverter: reverter-0066.sql.
begin;
-- 0066 — Avisos de cancelamento e de atendimento concluído pelo WhatsApp (Etapa 4 do plano comercial, 2026-11-27)
--
-- Os dois eventos já entram em outbox_events (enqueue_booking_event, 0021: dedup_key, consentimento e limite por
-- telefone) e já têm texto padrão (buildMessage em supabase/functions/_shared/messages.ts), mas a fila não os enviava
-- (ficavam como 'registro', 0063). Agora cada barbearia liga cada aviso, e os dois começam DESLIGADOS:
--   barbershops.aviso_cancelamento_desde / aviso_conclusao_desde: null = desligado; data = ligado desde então.
-- Só sai o evento criado DEPOIS da ativação. O que ficou pendente antes, ou com o aviso desligado, a própria fila cancela
-- com o motivo 'aviso_desligado' (como o retorno desativado, 0020): nunca dispara aviso antigo.
-- Tentativas, recuo (0044), revezamento entre barbearias (0045) e a instância de cada barbearia continuam iguais.
-- outbox_summary (0063): pendente desses dois tipos deixa de ser 'registro' (só fica pendente quando vai sair).
-- Reversão: supabase/aplicar/reverter-0066.sql.

alter table public.barbershops
  add column if not exists aviso_cancelamento_desde timestamptz,
  add column if not exists aviso_conclusao_desde timestamptz;

comment on column public.barbershops.aviso_cancelamento_desde is 'Aviso de cancelamento pelo WhatsApp ligado desde (null = desligado). Só sai o cancelamento posterior.';
comment on column public.barbershops.aviso_conclusao_desde is 'Aviso de atendimento concluído pelo WhatsApp ligado desde (null = desligado). Só sai a conclusão posterior.';

create or replace function public.save_extra_notices(p_barbershop_id uuid, p_cancelamento boolean, p_conclusao boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role(p_barbershop_id, array['proprietario', 'gerente']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_cancelamento is null or p_conclusao is null then
    raise exception 'invalid_notices' using errcode = 'P0001';
  end if;
  -- ligar de novo mantém a data; desligar apaga, e religar depois começa um novo corte
  update public.barbershops
  set aviso_cancelamento_desde = case when p_cancelamento then coalesce(aviso_cancelamento_desde, now()) end,
      aviso_conclusao_desde = case when p_conclusao then coalesce(aviso_conclusao_desde, now()) end
  where id = p_barbershop_id;
end;
$$;

revoke all on function public.save_extra_notices(uuid, boolean, boolean) from public, anon;
grant execute on function public.save_extra_notices(uuid, boolean, boolean) to authenticated;

-- claim_whatsapp_outbox: a da 0045 + a limpeza dos avisos desligados ou anteriores à ativação + os dois tipos na regra
create or replace function public.claim_whatsapp_outbox(p_limit integer default 20)
returns table (id uuid, barbershop_id uuid, booking_id uuid, tipo text, destino text, payload jsonb, tentativas integer, instancia text, modelo text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    p_limit := 20;
  end if;
  perform private.manter_fila();

  -- retorno desligado depois de enfileirar (ou deixado pelo agendador antigo, de 30/45/60 dias): não sai
  update public.outbox_events e
  set status = 'cancelado', ultimo_erro = 'retorno_desativado', atualizado_em = now()
  from public.barbershops s
  where s.id = e.barbershop_id and not s.retorno_ativo
    and e.tipo like 'reativacao\_%' and e.status in ('pendente', 'bloqueado');

  -- 0066: cancelamento e conclusão só saem com o aviso ligado e se aconteceram DEPOIS da ativação
  update public.outbox_events e
  set status = 'cancelado', ultimo_erro = 'aviso_desligado', atualizado_em = now()
  from public.barbershops s
  where s.id = e.barbershop_id and e.canal = 'whatsapp' and e.status in ('pendente', 'bloqueado')
    and ((e.tipo = 'reserva_cancelada' and (s.aviso_cancelamento_desde is null or e.criado_em < s.aviso_cancelamento_desde))
      or (e.tipo = 'atendimento_concluido' and (s.aviso_conclusao_desde is null or e.criado_em < s.aviso_conclusao_desde)));

  return query
  with candidatos as (
    -- Revezamento entre barbearias: a 1ª da vez de cada barbearia, depois a 2ª de cada uma, e assim por diante (cada uma
    -- em ordem de proximo_envio). Uma barbearia com muitos avisos não ocupa a vez das outras.
    select e.id, e.proximo_envio, row_number() over (partition by e.barbershop_id order by e.proximo_envio, e.id) as vez
    from public.outbox_events e
    where e.status = 'pendente' and e.proximo_envio <= now() and e.canal = 'whatsapp'
      and (e.tipo = 'reserva_confirmada' or e.tipo like 'lembrete\_%' or e.tipo like 'reativacao\_%'
        or (e.tipo = 'reserva_reagendada' and e.max_tentativas = 1) or e.tipo in ('reserva_cancelada', 'atendimento_concluido'))
  ), alvo as (
    select o.id
    from public.outbox_events o
    join candidatos c on c.id = o.id
    where o.status = 'pendente'
    order by c.vez, c.proximo_envio
    limit p_limit
    for update of o skip locked
  ), marcado as (
    update public.outbox_events o
    set status = 'enviando', tentativas = o.tentativas + 1, atualizado_em = now()
    from alvo
    where o.id = alvo.id
    returning o.id, o.barbershop_id, o.booking_id, o.tipo, o.destino, o.payload, o.tentativas
  )
  select m.id, m.barbershop_id, m.booking_id, m.tipo, m.destino, m.payload, m.tentativas, i.evolution_instance_name,
         case when m.tipo = 'reserva_confirmada' then s.msg_confirmacao
              when m.tipo like 'reativacao\_%' then s.msg_retorno
              when m.tipo like 'lembrete\_%' then s.msg_lembrete end
  from marcado m
  join public.barbershops s on s.id = m.barbershop_id
  left join public.integration_accounts i on i.barbershop_id = m.barbershop_id and i.provider = 'whatsapp';
end;
$$;

-- outbox_summary: a da 0063 com a mesma regra de envio acima
create or replace function public.outbox_summary(p_barbershop_id uuid)
returns table (status text, total bigint)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if not private.has_role(p_barbershop_id, array['proprietario', 'gerente']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select case when e.status = 'pendente' and e.canal = 'whatsapp'
              and not (e.tipo = 'reserva_confirmada' or e.tipo like 'lembrete\_%' or e.tipo like 'reativacao\_%'
        or (e.tipo = 'reserva_reagendada' and e.max_tentativas = 1) or e.tipo in ('reserva_cancelada', 'atendimento_concluido')) then 'registro' else e.status end,
         count(*)
  from public.outbox_events e
  where e.barbershop_id = p_barbershop_id
  group by 1
  order by 1;
end;
$$;
commit;
