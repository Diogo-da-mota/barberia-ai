-- Cópia de supabase/migrations/0062_comissao_disponivel.sql para o banco remoto. Comissão prevista × disponível (F09,
-- opção A) e totais no banco (F20).
--   Aplicar SÓ com autorização do usuário: supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0062.sql
--   Publicar o front logo DEPOIS (as telas novas chamam commission_totals; o front antigo continua funcionando com a 0062,
--   só mostra "A repassar" pela regra antiga até o deploy). Reverter: supabase/aplicar/reverter-0062.sql
-- Conferir depois, só leitura: select count(*) from commissions where repassado_centavos <> case when status = 'liquidada' then valor_centavos else 0 end;  (= 0)
begin;
-- 0062 — Comissão prevista × disponível para repasse (F09, opção A aprovada pelo usuário em 2026-11-27) e totais
--        de comissões e repasses calculados no banco (F20)
--
-- Antes: a comissão nascia na conclusão e entrava inteira no repasse, paga ou não (QA-DB-04/10); estorno parcial não
-- mudava nada; as telas somavam só as 200 comissões mais recentes, mas o repasse pagava todas.
--
-- Agora:
--   * PREVISTA: igual a antes (na conclusão, sobre o preço da reserva, regra congelada, meio centavo para cima).
--   * DISPONÍVEL: a comissão × (pago e confirmado − estornos, limitado ao preço) ÷ preço, meio centavo para cima,
--     calculada sempre do total (nunca somando parcelas arredondadas): quitado = comissão inteira; não pago = 0. Vale
--     para percentual e fixo.
--   * REPASSE: paga a cada comissão "disponível − já repassado" (`repassado_centavos`); a comissão só vira
--     'liquidada' quando o repassado chega à comissão. A soma dos repasses nunca passa da comissão (check).
--   * ESTORNO antes do repasse reduz o disponível; o que deixaria o disponível abaixo do já repassado é recusado
--     (`commission_settled`). Estorno total sem repasse cancela a comissão, como antes.
--   * Já repassadas: preservadas (repassado = comissão). Nenhum valor, repasse ou lançamento antigo muda.
--   * `commission_totals(barbearia)`: a repassar, aguardando pagamento, repassado e nº de repasses por profissional,
--     somando TODOS os registros (gestão: todos; barbeiro: só o próprio card).

alter table public.commissions add column repassado_centavos integer not null default 0;
update public.commissions set repassado_centavos = valor_centavos where status = 'liquidada';
alter table public.commissions add constraint commissions_repassado_limite check (repassado_centavos between 0 and valor_centavos);

-- Quanto da comissão já pode ser repassado (inclui o que já foi). Só leitura; chamada pelas funções abaixo.
create function private.commission_available(p_commission_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when c.base_centavos <= 0 then c.valor_centavos
    else ((c.valor_centavos::bigint * least(greatest(
           (select coalesce(sum(p.valor_centavos), 0) from public.payments p where p.booking_id = c.booking_id and p.confirmado_em is not null)
         - (select coalesce(sum(r.valor_centavos), 0) from public.refunds r join public.payments p on p.id = r.payment_id where p.booking_id = c.booking_id),
           0), c.base_centavos) + c.base_centavos / 2) / c.base_centavos)::integer
    end
  from public.commissions c
  where c.id = p_commission_id;
$$;
revoke all on function private.commission_available(uuid) from public, anon, authenticated;

create or replace function public.create_payout(p_professional_id uuid, p_idempotency_key text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  pr public.professionals%rowtype;
  e public.payouts%rowtype;
  v_ids uuid[];
  v_partes integer[];
  v_total bigint;
  v_liquidado bigint;
  v_id uuid;
begin
  select * into pr from public.professionals where id = p_professional_id for update;
  if pr.id is null or not private.has_role(pr.barbershop_id, array['proprietario', 'gerente']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) not between 1 and 120 then
    raise exception 'invalid_payout' using errcode = 'P0001';
  end if;
  select * into e from public.payouts where barbershop_id = pr.barbershop_id and idempotency_key = p_idempotency_key;
  if e.id is not null then
    if e.professional_id = pr.id then
      return e.id;
    end if;
    raise exception 'idempotency_conflict' using errcode = 'P0001';
  end if;
  -- Trava as comissões ANTES de calcular: um estorno simultâneo espera, e o que ele mudou já entra na conta.
  perform 1 from public.commissions where professional_id = pr.id and status = 'provisionada' for update;
  -- Parte de cada comissão = disponível − já repassado, calculada UMA vez (pagamento confirmado no meio fica para o próximo).
  select coalesce(array_agg(x.id), '{}'), coalesce(array_agg(x.parte), '{}'), coalesce(sum(x.parte), 0)
  into v_ids, v_partes, v_total
  from (select c.id, private.commission_available(c.id) - c.repassado_centavos parte
        from public.commissions c where c.professional_id = pr.id and c.status = 'provisionada') x
  where x.parte > 0;
  if v_total <= 0 then
    raise exception 'nothing_to_pay' using errcode = 'P0001';
  end if;
  insert into public.payouts (barbershop_id, professional_id, valor_centavos, idempotency_key, registrado_por)
  values (pr.barbershop_id, pr.id, v_total, p_idempotency_key, auth.uid())
  returning id into v_id;
  with liquidadas as (
    update public.commissions c
    set repassado_centavos = c.repassado_centavos + x.parte,
        status = case when c.repassado_centavos + x.parte = c.valor_centavos then 'liquidada' else 'provisionada' end,
        payout_id = v_id
    from unnest(v_ids, v_partes) as x(id, parte)
    where c.id = x.id and c.status = 'provisionada'
    returning x.parte
  )
  select coalesce(sum(parte), 0) into v_liquidado from liquidadas;
  -- Nada fica repassado acima do disponível (estorno no meio) nem diferente do valor do repasse.
  if v_liquidado <> v_total
     or exists (select 1 from public.commissions where id = any(v_ids) and repassado_centavos > private.commission_available(id)) then
    raise exception 'payout_conflict' using errcode = 'P0001';
  end if;
  insert into public.financial_ledger (barbershop_id, tipo, valor_centavos, professional_id, ref_id)
  values (pr.barbershop_id, 'repasse', -v_total, pr.id, v_id);
  return v_id;
end;
$$;

create or replace function public.refund_payment(p_payment_id uuid, p_valor_centavos integer, p_motivo text, p_idempotency_key text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  pay public.payments%rowtype;
  b public.bookings%rowtype;
  e public.refunds%rowtype;
  v_ja_estornado bigint;
  v_liquido bigint;
  v_id uuid;
  c public.commissions%rowtype;
begin
  select * into pay from public.payments where id = p_payment_id;
  if pay.id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into b from public.bookings where id = pay.booking_id for update;
  if not private.has_role(pay.barbershop_id, array['proprietario', 'gerente']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if pay.confirmado_em is null then
    raise exception 'payment_not_confirmed' using errcode = 'P0001'; -- só se estorna o que entrou no caixa
  end if;
  if p_valor_centavos is null or p_valor_centavos <= 0
     or p_idempotency_key is null or length(p_idempotency_key) not between 1 and 120
     or (p_motivo is not null and length(p_motivo) > 300) then
    raise exception 'invalid_refund' using errcode = 'P0001';
  end if;

  select * into e from public.refunds where barbershop_id = pay.barbershop_id and idempotency_key = p_idempotency_key;
  if e.id is not null then
    if e.payment_id = pay.id and e.valor_centavos = p_valor_centavos then
      return e.id;
    end if;
    raise exception 'idempotency_conflict' using errcode = 'P0001';
  end if;

  -- A comissão é travada antes de decidir: um repasse simultâneo espera este estorno terminar (ou o contrário).
  select * into c from public.commissions where booking_id = b.id for update;
  select coalesce(sum(valor_centavos), 0) into v_ja_estornado from public.refunds where payment_id = pay.id;
  if v_ja_estornado + p_valor_centavos > pay.valor_centavos then
    raise exception 'over_refund' using errcode = 'P0001';
  end if;

  insert into public.refunds (barbershop_id, payment_id, valor_centavos, motivo, idempotency_key, registrado_por)
  values (pay.barbershop_id, pay.id, p_valor_centavos, p_motivo, p_idempotency_key, auth.uid())
  returning id into v_id;
  insert into public.financial_ledger (barbershop_id, tipo, valor_centavos, professional_id, booking_id, ref_id)
  values (pay.barbershop_id, 'estorno', -p_valor_centavos, b.professional_id, b.id, v_id);
  -- 0062: o estorno não pode tirar o que já foi repassado (o disponível não fica abaixo do repassado; antes: só se liquidada)
  if c.id is not null and c.status <> 'cancelada'
     and private.commission_available(c.id) < (select repassado_centavos from public.commissions where id = c.id) then
    raise exception 'commission_settled' using errcode = 'P0001';
  end if;

  -- estorno total do atendimento antes do repasse cancela a comissão provisionada
  select coalesce(sum(p.valor_centavos), 0)
         - coalesce((select sum(r.valor_centavos) from public.refunds r where r.payment_id in (select id from public.payments where booking_id = b.id)), 0)
  into v_liquido
  from public.payments p where p.booking_id = b.id;
  if v_liquido = 0 and c.id is not null and c.status = 'provisionada' then
    update public.commissions set status = 'cancelada' where id = c.id and status = 'provisionada' and repassado_centavos = 0;
    if not found then
      raise exception 'commission_settled' using errcode = 'P0001';
    end if;
    insert into public.financial_ledger (barbershop_id, tipo, valor_centavos, professional_id, booking_id, ref_id)
    values (c.barbershop_id, 'comissao_cancelada', -c.valor_centavos, c.professional_id, c.booking_id, c.id);
  end if;
  return v_id;
end;
$$;

create or replace function public.finance_report(p_barbershop_id uuid, p_de date, p_ate date)
returns table (
  previsto_centavos bigint,
  recebido_centavos bigint,
  custos_centavos bigint,
  comissoes_provisionadas_centavos bigint,
  comissoes_liquidadas_centavos bigint,
  resultado_estimado_centavos bigint,
  despesas_a_pagar_centavos bigint
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_fuso text;
  v_prev bigint;
  v_rec bigint;
  v_cus bigint;
  v_prov bigint;
  v_liq bigint;
  v_pend bigint;
begin
  if not private.has_role(p_barbershop_id, array['proprietario', 'gerente']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_de is null or p_ate is null or p_ate < p_de then
    raise exception 'invalid_period' using errcode = 'P0001';
  end if;
  select fuso into v_fuso from public.barbershops where id = p_barbershop_id;

  select coalesce(sum(preco_centavos), 0) into v_prev from public.bookings
  where barbershop_id = p_barbershop_id and status in ('pendente', 'confirmado', 'concluido')
    and (inicio at time zone v_fuso)::date between p_de and p_ate;
  -- Recebido = pagamentos confirmados (data da confirmação) − estornos (data do estorno): a mesma conta do Resumo,
  -- do Início e das Análises. As funções do sistema gravam o razão junto, no mesmo instante, então o valor é o mesmo.
  select coalesce((select sum(valor_centavos) from public.payments
                   where barbershop_id = p_barbershop_id and confirmado_em is not null
                     and (confirmado_em at time zone v_fuso)::date between p_de and p_ate), 0)
       - coalesce((select sum(valor_centavos) from public.refunds
                   where barbershop_id = p_barbershop_id
                     and (criado_em at time zone v_fuso)::date between p_de and p_ate), 0)
  into v_rec;
  select coalesce(sum(case when situacao = 'paga' then valor_pago_centavos else valor_centavos end), 0) into v_cus
  from public.expenses
  where barbershop_id = p_barbershop_id
    and ((situacao = 'legado' and data between p_de and p_ate) or (situacao = 'paga' and pago_em between p_de and p_ate));
  select coalesce(sum(valor_centavos), 0) into v_pend from public.expenses
  where barbershop_id = p_barbershop_id and situacao = 'pendente' and data between p_de and p_ate;
  -- 0062: "não repassadas" = comissão − já repassado; "já repassadas" = o que foi repassado (inclui o repasse parcial).
  -- A soma das duas é a mesma de antes, então o resultado estimado não muda.
  select coalesce(sum(valor_centavos - repassado_centavos) filter (where status = 'provisionada'), 0),
         coalesce(sum(repassado_centavos) filter (where status <> 'cancelada'), 0)
  into v_prov, v_liq from public.commissions
  where barbershop_id = p_barbershop_id and (criado_em at time zone v_fuso)::date between p_de and p_ate;

  return query select v_prev, v_rec, v_cus, v_prov, v_liq, v_rec - v_cus - v_prov - v_liq, v_pend;
end;
$$;

-- Totais por profissional, de TODAS as comissões e repasses (as telas não somam mais a lista de 200).
create function public.commission_totals(p_barbershop_id uuid)
returns table (
  professional_id uuid,
  nome text,
  avatar_path text,
  disponivel_centavos bigint,
  aguardando_centavos bigint,
  repassado_centavos bigint,
  repasses bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with permitidos as (
    select p.id, p.nome, p.avatar_path from public.professionals p
    where p.barbershop_id = p_barbershop_id
      and (private.has_role(p_barbershop_id, array['proprietario', 'gerente']) or private.is_my_professional(p.id))
  ), abertas as (
    select c.professional_id, c.valor_centavos, c.repassado_centavos,
           greatest(private.commission_available(c.id), c.repassado_centavos) liberado
    from public.commissions c join permitidos pe on pe.id = c.professional_id
    where c.status = 'provisionada'
  )
  select pe.id, pe.nome, pe.avatar_path,
         coalesce((select sum(a.liberado - a.repassado_centavos) from abertas a where a.professional_id = pe.id), 0)::bigint,
         coalesce((select sum(a.valor_centavos - a.liberado) from abertas a where a.professional_id = pe.id), 0)::bigint,
         coalesce((select sum(o.valor_centavos) from public.payouts o where o.professional_id = pe.id), 0)::bigint,
         (select count(*) from public.payouts o where o.professional_id = pe.id)
  from permitidos pe
  where exists (select 1 from public.commissions c where c.professional_id = pe.id and c.status <> 'cancelada')
     or exists (select 1 from public.payouts o where o.professional_id = pe.id)
  order by 4 desc, 2;
$$;
revoke all on function public.commission_totals(uuid) from public, anon;
grant execute on function public.commission_totals(uuid) to authenticated;
commit;
