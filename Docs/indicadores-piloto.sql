-- Indicadores do piloto comercial (Etapa 10). SÓ LEITURA, usa apenas tabelas existentes; nenhum dado pessoal sai.
--   supabase db query --remote=hbkbdqctelembzqiptpi --read-only -f Docs/indicadores-piloto.sql
-- Período padrão: últimos 30 dias (troque o intervalo abaixo). "Ativa" = barbearia com reserva criada no período.
with periodo as (select now() - interval '30 days' as de, now() as ate),
ativas as (
  select distinct b.barbershop_id from public.bookings b, periodo p where b.criado_em >= p.de and b.criado_em < p.ate
),
ativas_antes as (
  select distinct b.barbershop_id from public.bookings b, periodo p
  where b.criado_em >= p.de - interval '30 days' and b.criado_em < p.de
)
select json_build_object(
  'barbearias_cadastradas', (select count(*) from public.barbershops),
  'barbearias_novas_no_periodo', (select count(*) from public.barbershops s, periodo p where s.criado_em >= p.de),
  'barbearias_ativas', (select count(*) from ativas),
  'agendamentos_criados', (select count(*) from public.bookings b, periodo p where b.criado_em >= p.de and b.criado_em < p.ate),
  'atendimentos_concluidos', (select count(*) from public.bookings b, periodo p where b.status = 'concluido' and b.inicio >= p.de and b.inicio < p.ate),
  'cancelamentos', (select count(*) from public.bookings b, periodo p where b.status = 'cancelado' and b.inicio >= p.de and b.inicio < p.ate),
  'faltas', (select count(*) from public.bookings b, periodo p where b.status = 'nao_compareceu' and b.inicio >= p.de and b.inicio < p.ate),
  'assinaturas', (select json_object_agg(status, n) from (select status, count(*) n from public.subscriptions group by 1) x),
  'falhas_whatsapp_7d', (select count(*) from public.outbox_events where status = 'falhou' and criado_em > now() - interval '7 days'),
  'rotinas_com_falha_7d', (select count(*) from cron.job_run_details where status <> 'succeeded' and start_time > now() - interval '7 days'),
  'retencao_30d', (select case when count(*) = 0 then null
                    else round(100.0 * count(*) filter (where barbershop_id in (select barbershop_id from ativas)) / count(*), 1) end
                   from ativas_antes)
) as indicadores;
