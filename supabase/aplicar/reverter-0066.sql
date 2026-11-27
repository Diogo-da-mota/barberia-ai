-- Reversão da 0066: volta a fila (claim_whatsapp_outbox da 0045) e o resumo (outbox_summary da 0063) ao que eram e
-- remove os avisos de cancelamento e conclusão. Publicar ANTES o front anterior (o atual também funciona sem a 0066:
-- mostra os dois avisos como "Ainda não sai pelo WhatsApp"). Eventos já enviados continuam no histórico.
--   supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/reverter-0066.sql
begin;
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

  return query
  with candidatos as (
    -- Revezamento entre barbearias: a 1ª da vez de cada barbearia, depois a 2ª de cada uma, e assim por diante (cada uma
    -- em ordem de proximo_envio). Uma barbearia com muitos avisos não ocupa a vez das outras.
    select e.id, e.proximo_envio, row_number() over (partition by e.barbershop_id order by e.proximo_envio, e.id) as vez
    from public.outbox_events e
    where e.status = 'pendente' and e.proximo_envio <= now() and e.canal = 'whatsapp'
      and (e.tipo = 'reserva_confirmada' or e.tipo like 'lembrete\_%' or e.tipo like 'reativacao\_%'
        or (e.tipo = 'reserva_reagendada' and e.max_tentativas = 1))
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
        or (e.tipo = 'reserva_reagendada' and e.max_tentativas = 1)) then 'registro' else e.status end,
         count(*)
  from public.outbox_events e
  where e.barbershop_id = p_barbershop_id
  group by 1
  order by 1;
end;
$$;

drop function if exists public.save_extra_notices(uuid, boolean, boolean);
alter table public.barbershops drop column if exists aviso_cancelamento_desde, drop column if exists aviso_conclusao_desde;
commit;
