-- Cópia de supabase/migrations/0061_recebido_fonte_unica.sql para o banco remoto. "Recebido" com uma fonte só (F04).
--   Aplicar SÓ com autorização do usuário: supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0061.sql
--   Não precisa de deploy do front. Nenhum dado é alterado. Reverter: supabase/aplicar/reverter-0061.sql
-- Conferir depois, só leitura: recebido de novembro da TICO = pagamentos confirmados − estornos (hoje R$ 0,00).
begin;
-- 0061 — "Recebido" com uma fonte só (F04, auditoria 2026-11-26)
--
-- Problema: o card "Receita (recebido)" do Financeiro e o Início somavam o razão (financial_ledger), enquanto o gráfico,
-- a origem, as movimentações e as Análises somam os pagamentos confirmados menos os estornos. Na TICO o razão tem um
-- lançamento de R$ 100 (07/11) cujo pagamento e reserva não existem mais (removidos fora das funções do sistema; o razão
-- é imutável e ficou): o card mostrava R$ 100 e o resto, R$ 0.
--
-- Correção: finance_report passa a somar as mesmas tabelas das telas. Assinatura, colunas, permissões e as demais
-- contas (previsto, custos, comissões, resultado, a pagar) não mudam. Nenhum dado é alterado; o razão fica como está.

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
commit;
