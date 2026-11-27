-- 0060 — Realtime para a sincronização entre sessões (F05, auditoria 2026-11-26)
--
-- Problema: a publicação supabase_realtime existia vazia; o painel aberto em outro aparelho só via uma reserva nova,
-- um pagamento ou uma despesa depois de 5 minutos ou recarregando a página.
--
-- Só estas 6 tabelas entram (nada de "todas as tabelas"): reservas, pagamentos, despesas, o razão financeiro (cobre
-- estorno, comissão, repasse e despesa paga), a fila de avisos e as respostas do WhatsApp. O front assina com filtro
-- por barbearia (painel) ou pela conta do cliente; o RLS de cada tabela decide quem recebe cada linha, exatamente como
-- na API (cliente só as próprias reservas; dinheiro e mensagens só proprietário/gerente). Política e dados não mudam.
-- Sem a publicação (ex.: banco local de teste) não faz nada; repetir não duplica.
--
-- Como desfazer: alter publication supabase_realtime drop table public.bookings, public.payments, public.expenses,
--   public.financial_ledger, public.outbox_events, public.inbound_webhook_events;
do $$
declare
  t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;
  foreach t in array array['bookings', 'payments', 'expenses', 'financial_ledger', 'outbox_events', 'inbound_webhook_events'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
