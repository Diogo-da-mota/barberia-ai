-- Cópia de supabase/migrations/0064_sinais_realtime.sql para o banco remoto. Sinais do Realtime (N1–N3, Etapa 5).
--   Aplicar SÓ com autorização do usuário: supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0064.sql
--   Aplicar ANTES do deploy do front (o front novo escuta realtime_signals; sem a tabela o canal só não recebe esses sinais).
--   Nenhum dado existente muda. Reverter: supabase/aplicar/reverter-0064.sql
begin;
-- 0064 — Sinais do Realtime para o que não chegava ao vivo (N1–N3, auditoria Etapa 5, 2026-11-27)
--
-- Medido em produção: a exclusão de despesa, o bloqueio de horário, a regra de comissão e o "Meus ganhos" do barbeiro só
-- atualizavam ao reabrir a tela. Causas: o Realtime não entrega exclusão com filtro; blocks/regras ficam fora da
-- publicação; o barbeiro não lê pagamentos nem o razão (RLS, correto).
--
-- Correção, reaproveitando o canal da 0060 (nenhum canal novo): gatilhos gravam um SINAL (barbearia, profissional, tabela)
-- em realtime_signals, publicada e filtrada por barbearia. O front já atualiza as consultas operacionais a cada evento
-- (com espera de 300 ms). O RLS decide quem recebe: a gestão, todos os sinais da barbearia; o barbeiro, só os do
-- próprio card (pagamento confirmado, estorno, repasse e bloqueio dele). Sem dado sensível: só ids e o nome da tabela.
-- Sinais com mais de 1 hora são apagados no sinal seguinte (a tabela não cresce).

create table public.realtime_signals (
  id bigint generated always as identity primary key,
  barbershop_id uuid not null references public.barbershops(id) on delete cascade,
  professional_id uuid,
  tabela text not null,
  criado_em timestamptz not null default now()
);
create index idx_realtime_signals_criado on public.realtime_signals (criado_em);
alter table public.realtime_signals enable row level security;
revoke all on table public.realtime_signals from public, anon, authenticated;
grant select on table public.realtime_signals to authenticated;
create policy realtime_signals_select on public.realtime_signals for select to authenticated
  using (private.has_role(barbershop_id, array['proprietario', 'gerente'])
         or (professional_id is not null and private.is_my_professional(professional_id)));

create function private.realtime_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r jsonb;
  v_prof uuid;
begin
  if tg_op = 'DELETE' then r := to_jsonb(old); else r := to_jsonb(new); end if;
  if tg_table_name = 'occupancies' and r ->> 'kind' <> 'block' then
    return null; -- ocupação de reserva: a própria reserva já avisa
  end if;
  v_prof := case tg_table_name
    when 'payments' then (select b.professional_id from public.bookings b where b.id = (r ->> 'booking_id')::uuid)
    when 'refunds' then (select b.professional_id from public.payments p join public.bookings b on b.id = p.booking_id where p.id = (r ->> 'payment_id')::uuid)
    else (r ->> 'professional_id')::uuid
  end;
  insert into public.realtime_signals (barbershop_id, professional_id, tabela) values ((r ->> 'barbershop_id')::uuid, v_prof, tg_table_name);
  delete from public.realtime_signals where criado_em < now() - interval '1 hour';
  return null;
end;
$$;
revoke all on function private.realtime_signal() from public, anon, authenticated;

create trigger expenses_realtime_signal after delete on public.expenses for each row execute function private.realtime_signal();
create trigger occupancies_realtime_signal after insert or delete on public.occupancies for each row execute function private.realtime_signal();
create trigger commission_rules_realtime_signal after insert or update or delete on public.commission_rules for each row execute function private.realtime_signal();
create trigger payments_realtime_signal after update of confirmado_em on public.payments for each row execute function private.realtime_signal();
create trigger refunds_realtime_signal after insert on public.refunds for each row execute function private.realtime_signal();
create trigger payouts_realtime_signal after insert on public.payouts for each row execute function private.realtime_signal();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'realtime_signals') then
    alter publication supabase_realtime add table public.realtime_signals;
  end if;
end $$;
commit;
