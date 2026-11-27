-- Missão final (2026-11-27): remove SÓ as 5 reservas de TESTE da auditoria na TICO (cliente "Maria", número do próprio
-- usuário, todas canceladas, sem pagamento, comissão ou resposta), os eventos e os 15 avisos delas — inclusive os 3 avisos
-- de cancelamento que estavam pendentes (nunca enviados). Etapas 1 (09:45), 2 (10:30, 11:30, 12:30) e 5 (17:00) de 27/11.
-- Aborta se qualquer conferência divergir. O histórico imutável (razão, histórico de despesas) não é tocado.
begin;
do $$
declare
  ids constant uuid[] := array['db525068-3689-4c1e-80b1-c2f6dc952c14', '1a5d52ab-fc95-45e2-be9b-cb0585bff8be', '07c625e4-9b2f-4d3e-8e41-50c8164f3941',
                               'cb28b708-45b6-424b-9b4d-b0dece704037', '2f72a595-4e19-48f7-b3ec-965cd91d69fb']::uuid[];
begin
  if (select count(*) from public.bookings bk join public.barbershops b on b.id = bk.barbershop_id
      where bk.id = any(ids) and b.slug = 'babearia-do-tico' and bk.status = 'cancelado' and bk.cliente_nome = 'Maria'
        and bk.criado_em >= '2026-11-26' and bk.inicio::date = '2026-11-27') <> 5 then
    raise exception 'reservas de teste não conferem; nada foi apagado';
  end if;
  if exists (select 1 from public.payments where booking_id = any(ids)) or exists (select 1 from public.commissions where booking_id = any(ids))
     or exists (select 1 from public.inbound_webhook_events where booking_id = any(ids)) then
    raise exception 'reserva de teste com pagamento, comissão ou resposta; nada foi apagado';
  end if;
  delete from public.outbox_events where booking_id = any(ids);
  delete from public.booking_events where booking_id = any(ids);
  delete from public.occupancies o using public.bookings bk where bk.id = any(ids) and o.id = bk.occupancy_id;
  delete from public.bookings where id = any(ids);
end $$;
select (select count(*) from public.bookings where id in ('db525068-3689-4c1e-80b1-c2f6dc952c14','1a5d52ab-fc95-45e2-be9b-cb0585bff8be','07c625e4-9b2f-4d3e-8e41-50c8164f3941','cb28b708-45b6-424b-9b4d-b0dece704037','2f72a595-4e19-48f7-b3ec-965cd91d69fb')) reservas,
       (select count(*) from public.outbox_events where status = 'pendente') avisos_pendentes,
       (select count(*) from public.bookings bk join public.barbershops b on b.id = bk.barbershop_id where b.slug = 'babearia-do-tico') reservas_tico;
commit;
