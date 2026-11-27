-- Cópia de supabase/migrations/0065_sinais_cascata.sql para o banco remoto. Correção da 0064 (exclusão em cascata).
--   Aplicar SÓ com autorização do usuário: supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0065.sql
--   Nenhum dado é alterado. Reverter: reaplicar a função da 0064 (supabase/aplicar/0064.sql recria tudo; ou reverter-0064.sql).
begin;
-- 0065 — Correção da 0064: apagar uma barbearia (cascata de bloqueios e regras) não pode falhar por causa dos sinais
--
-- Achado na validação em produção (2026-11-27), antes das limpezas: o gatilho da 0064 gravava um sinal apontando para a
-- barbearia que estava sendo apagada, e a FK de realtime_signals interrompia a exclusão. Agora o sinal só é gravado se a
-- barbearia ainda existe. Nada mais muda (mesmos gatilhos, mesmas regras de acesso). Nenhum dado é alterado.

create or replace function private.realtime_signal()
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
  -- só se a barbearia ainda existe: ao apagar a barbearia, a cascata de bloqueios e regras não tem quem avisar (e a FK quebraria)
  insert into public.realtime_signals (barbershop_id, professional_id, tabela)
  select (r ->> 'barbershop_id')::uuid, v_prof, tg_table_name
  where exists (select 1 from public.barbershops where id = (r ->> 'barbershop_id')::uuid);
  delete from public.realtime_signals where criado_em < now() - interval '1 hour';
  return null;
end;
$$;
commit;
