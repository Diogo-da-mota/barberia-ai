-- REVERSÃO da 0060: tira as 6 tabelas da publicação do Realtime (o front volta a atualizar só na mesma sessão).
--   supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/reverter-0060.sql
begin;
alter publication supabase_realtime drop table public.bookings, public.payments, public.expenses,
  public.financial_ledger, public.outbox_events, public.inbound_webhook_events;
commit;
