-- Etapa 1 (auditoria 2026-11-26) — conferência SÓ DE LEITURA antes e depois de aplicar 0058/0059 e a limpeza QA_AUDIT.
--   supabase db query --remote=hbkbdqctelembzqiptpi --read-only -f supabase/aplicar/etapa1-conferencia.sql

-- 1) Projeto e versão do Postgres
select current_database() as banco, current_setting('server_version') as postgres;

-- 2) Histórico de migrations registrado (o remoto não lista 0004+; aplicamos por arquivo — ver CLAUDE.md)
select version, name from supabase_migrations.schema_migrations order by version desc limit 5;

-- 3) 0058/0059 já aplicadas?
select position('comercial' in pg_get_functiondef('private.subscription_allows(uuid)'::regprocedure)) > 0 as tem_0058,
       position('aceita_reservas' in pg_get_functiondef('public.get_public_shop(text)'::regprocedure)) > 0 as tem_0059;

-- 4) Planos (cobrança) e quem a 0058 muda: só 'trial' vencido em plano não comercial
select id, comercial, max_profissionais, trial_dias from public.plans order by ordem;
select s.status, s.trial_ate < now() as teste_vencido, p.comercial, count(*) as barbearias,
       -- a mesma regra de private.subscription_allows, escrita aqui porque o papel só leitura não executa a função privada
       count(*) filter (where (s.status = 'trial' and s.trial_ate <= now()) or s.status in ('suspensa', 'cancelada')
         or (s.status = 'inadimplente' and coalesce(s.periodo_fim, now()) + interval '7 days' <= now())) as bloqueadas_regra_0008,
       count(*) filter (where (s.status = 'trial' and s.trial_ate <= now() and p.comercial) or s.status in ('suspensa', 'cancelada')
         or (s.status = 'inadimplente' and coalesce(s.periodo_fim, now()) + interval '7 days' <= now())) as bloqueadas_regra_0058
from public.subscriptions s join public.plans p on p.id = s.plan_id
group by 1, 2, 3 order by 1, 2;

-- 5) Barbearia QA_AUDIT: identidade e linhas em TODA tabela pública com barbershop_id (precisa dar 1 em memberships,
--    1 em subscriptions/barbershop_slugs e 0 no resto)
select id, nome, slug, status, criado_em from public.barbershops where id = '86e0ec16-8607-4479-a712-1e35551faf68';
select c.table_name,
       (xpath('/row/n/text()', query_to_xml(format('select count(*) as n from public.%I where barbershop_id = %L',
         c.table_name, '86e0ec16-8607-4479-a712-1e35551faf68'), false, true, '')))[1]::text::int as linhas
from information_schema.columns c
join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
where c.table_schema = 'public' and c.column_name = 'barbershop_id'
order by linhas desc, c.table_name;
