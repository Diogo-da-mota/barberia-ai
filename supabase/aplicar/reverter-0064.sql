-- Reverte a 0064: tira realtime_signals da publicação, remove os gatilhos, a função e a tabela. Nenhum outro dado muda.
--   supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/reverter-0064.sql
begin;
do $$ begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'realtime_signals') then
    alter publication supabase_realtime drop table public.realtime_signals;
  end if;
end $$;
drop trigger expenses_realtime_signal on public.expenses;
drop trigger occupancies_realtime_signal on public.occupancies;
drop trigger commission_rules_realtime_signal on public.commission_rules;
drop trigger payments_realtime_signal on public.payments;
drop trigger refunds_realtime_signal on public.refunds;
drop trigger payouts_realtime_signal on public.payouts;
drop function private.realtime_signal();
drop table public.realtime_signals;
commit;
