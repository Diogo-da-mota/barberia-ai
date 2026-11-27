-- Reverte a 0063: outbox_summary volta a versão da 0006 (pendente sem separar o que não sai).
--   supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/reverter-0063.sql
begin;
create or replace function public.outbox_summary(p_barbershop_id uuid)
returns table (status text, total bigint)
language plpgsql
security definer
stable
set search_path = ''
as $$
begin
  if not private.has_role(p_barbershop_id, array['proprietario', 'gerente']) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select e.status, count(*) from public.outbox_events e where e.barbershop_id = p_barbershop_id group by e.status order by e.status;
end;
$$;
commit;
