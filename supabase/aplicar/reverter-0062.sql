-- Reverte a 0062: volta create_payout/refund_payment da 0042 e finance_report da 0061; remove commission_totals,
-- private.commission_available e a coluna repassado_centavos. Comissões, repasses e lançamentos não são apagados.
--   supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/reverter-0062.sql
--   TRAVA: com algum repasse PARCIAL (comissão ainda em aberto com parte repassada) a reversão é recusada, porque a
--   regra antiga pagaria a comissão inteira de novo. Nesse caso, decidir com o usuário antes.
begin;
do $$
begin
  if exists (select 1 from public.commissions where status = 'provisionada' and repassado_centavos > 0) then
    raise exception 'reversao_bloqueada: ha repasse parcial em comissao aberta';
  end if;
end $$;
drop function public.commission_totals(uuid);
create or replace function public.create_payout(p_professional_id uuid, p_idempotency_key text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  pr public.professionals%rowtype;
  e public.payouts%rowtype;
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

  -- Soma e liquida o MESMO conjunto: as comissões provisionadas ficam travadas até o fim, e a soma do que foi liquidado tem
  -- de bater com o valor do repasse (um estorno simultâneo nunca deixa repasse sem comissão).
  select coalesce(sum(valor_centavos), 0) into v_total
  from (select valor_centavos from public.commissions where professional_id = pr.id and status = 'provisionada' for update) provisionadas;
  if v_total <= 0 then
    raise exception 'nothing_to_pay' using errcode = 'P0001';
  end if;
  insert into public.payouts (barbershop_id, professional_id, valor_centavos, idempotency_key, registrado_por)
  values (pr.barbershop_id, pr.id, v_total, p_idempotency_key, auth.uid())
  returning id into v_id;
  with liquidadas as (
    update public.commissions set status = 'liquidada', payout_id = v_id
    where professional_id = pr.id and status = 'provisionada'
    returning valor_centavos
  )
  select coalesce(sum(valor_centavos), 0) into v_liquidado from liquidadas;
  if v_liquidado <> v_total then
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
  if c.id is not null and c.status = 'liquidada' then
    raise exception 'commission_settled' using errcode = 'P0001';
  end if;
  select coalesce(sum(valor_centavos), 0) into v_ja_estornado from public.refunds where payment_id = pay.id;
  if v_ja_estornado + p_valor_centavos > pay.valor_centavos then
    raise exception 'over_refund' using errcode = 'P0001';
  end if;

  insert into public.refunds (barbershop_id, payment_id, valor_centavos, motivo, idempotency_key, registrado_por)
  values (pay.barbershop_id, pay.id, p_valor_centavos, p_motivo, p_idempotency_key, auth.uid())
  returning id into v_id;
  insert into public.financial_ledger (barbershop_id, tipo, valor_centavos, professional_id, booking_id, ref_id)
  values (pay.barbershop_id, 'estorno', -p_valor_centavos, b.professional_id, b.id, v_id);

  -- estorno total do atendimento antes do repasse cancela a comissão provisionada
  select coalesce(sum(p.valor_centavos), 0)
         - coalesce((select sum(r.valor_centavos) from public.refunds r where r.payment_id in (select id from public.payments where booking_id = b.id)), 0)
  into v_liquido
  from public.payments p where p.booking_id = b.id;
  if v_liquido = 0 and c.id is not null and c.status = 'provisionada' then
    update public.commissions set status = 'cancelada' where id = c.id and status = 'provisionada';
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
  select coalesce(sum(valor_centavos) filter (where status = 'provisionada'), 0),
         coalesce(sum(valor_centavos) filter (where status = 'liquidada'), 0)
  into v_prov, v_liq from public.commissions
  where barbershop_id = p_barbershop_id and (criado_em at time zone v_fuso)::date between p_de and p_ate;

  return query select v_prev, v_rec, v_cus, v_prov, v_liq, v_rec - v_cus - v_prov - v_liq, v_pend;
end;
$$;

drop function private.commission_available(uuid);
alter table public.commissions drop constraint commissions_repassado_limite;
alter table public.commissions drop column repassado_centavos;
commit;
