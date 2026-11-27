-- 0058 — Teste grátis sem cobrança (F02, auditoria 2026-11-26)
--
-- Problema: o teste de 14 dias vencia e o banco recusava toda reserva e ativação de profissional, mas a cobrança
-- ainda não existe (nenhum plano é `comercial`), então a barbearia não tinha como regularizar.
--
-- Regra nova (só em private.subscription_allows):
--   * status 'trial' vencido NÃO bloqueia enquanto o plano da barbearia não for comercial (sem cobrança);
--   * 'suspensa' e 'cancelada' continuam bloqueando (suspensão administrativa);
--   * 'inadimplente' mantém a carência de 7 dias; 'ativa' libera;
--   * limites do plano (max_profissionais), permissões e isolamento não mudam (outras funções).
-- Quando a cobrança existir, `update plans set comercial = true where id = …` faz o vencimento do teste voltar
-- a valer, sem nova migration. Nenhum dado é alterado.
--
-- Como desfazer: reaplicar private.subscription_allows da 0008 (sem o join com plans e sem "or not p.comercial").
create or replace function private.subscription_allows(p_barbershop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case s.status
      when 'trial' then s.trial_ate > now() or not p.comercial
      when 'ativa' then true
      when 'inadimplente' then coalesce(s.periodo_fim, now()) + interval '7 days' > now()
      else false
    end
    from public.subscriptions s join public.plans p on p.id = s.plan_id
    where s.barbershop_id = p_barbershop_id
  ), true) -- barbearia sem assinatura (legado) segue funcionando até o backfill
$$;
revoke all on function private.subscription_allows(uuid) from public, anon, authenticated;
