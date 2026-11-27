-- QA_AUDIT (auditoria de 2026-11-26): remove SÓ a barbearia de teste criada pela auditoria.
-- Identificador exato: 86e0ec16-8607-4479-a712-1e35551faf68 (slug 'qa-audit-principal', nome 'QA_AUDIT Barbearia Principal').
--
-- Conferência só de leitura feita em 2026-11-26, pela sessão do dono no app (RLS), com contagem por barbershop_id:
--   memberships 1 (o dono) · services 0 · professionals 0 · bookings 0 · payments 0 · refunds 0 · commissions 0
--   commission_rules 0 · payouts 0 · expenses 0 · financial_ledger 0 · media_objects 0 · outbox_events 0 · working_hours 0.
-- Conferência pelo CLI (só leitura, todas as tabelas com barbershop_id), 2026-11-26: memberships 1, subscriptions 1,
--   barbershop_slugs 1, audit_logs 1 ('barbershop.created' da própria barbearia de teste) e 0 em todas as outras.
--   ATENÇÃO: audit_logs.barbershop_id é ON DELETE CASCADE — esse único registro de criação sai junto com a barbearia.
-- Não há registro financeiro nem histórico imutável: nada disso é apagado (a trava abaixo aborta se aparecer algum).
--
-- Rodar SÓ com autorização do usuário:
--   supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/qa-audit-limpeza.sql
-- (o CLI precisa estar logado na conta dona do Barberia)

begin;

-- 1) Trava: id, slug e nome precisam bater, e nenhuma tabela com histórico pode ter linha desta barbearia.
do $$
declare
  v_id constant uuid := '86e0ec16-8607-4479-a712-1e35551faf68';
  v_bloqueio text;
begin
  if not exists (select 1 from public.barbershops where id = v_id and slug = 'qa-audit-principal' and nome = 'QA_AUDIT Barbearia Principal') then
    raise exception 'barbearia QA_AUDIT não encontrada com id, slug e nome esperados; nada foi apagado';
  end if;
  select string_agg(t, ', ') into v_bloqueio from (
    select 'bookings' t where exists (select 1 from public.bookings where barbershop_id = v_id)
    union all select 'payments' where exists (select 1 from public.payments where barbershop_id = v_id)
    union all select 'commissions' where exists (select 1 from public.commissions where barbershop_id = v_id)
    union all select 'payouts' where exists (select 1 from public.payouts where barbershop_id = v_id)
    union all select 'expenses' where exists (select 1 from public.expenses where barbershop_id = v_id)
    union all select 'financial_ledger' where exists (select 1 from public.financial_ledger where barbershop_id = v_id)
    union all select 'outbox_events' where exists (select 1 from public.outbox_events where barbershop_id = v_id)
    union all select 'media_objects' where exists (select 1 from public.media_objects where barbershop_id = v_id)
    union all select 'audit_logs (além da criação)' where exists (select 1 from public.audit_logs where barbershop_id = v_id and acao <> 'barbershop.created')
  ) x;
  if v_bloqueio is not null then
    raise exception 'a barbearia QA_AUDIT tem registros em: %; nada foi apagado', v_bloqueio;
  end if;
end $$;

-- 2) Remoção pelo id exato (assinatura, vínculo do dono e endereço registrado saem em cascata)
delete from public.barbershops
where id = '86e0ec16-8607-4479-a712-1e35551faf68' and slug = 'qa-audit-principal'
returning id, nome, slug;

-- 3) Conferência depois (tudo zero = nenhum resto)
select
  (select count(*) from public.barbershops where id = '86e0ec16-8607-4479-a712-1e35551faf68') barbearia,
  (select count(*) from public.subscriptions where barbershop_id = '86e0ec16-8607-4479-a712-1e35551faf68') assinatura,
  (select count(*) from public.memberships where barbershop_id = '86e0ec16-8607-4479-a712-1e35551faf68') vinculos,
  (select count(*) from public.barbershop_slugs where barbershop_id = '86e0ec16-8607-4479-a712-1e35551faf68') enderecos;

commit;
