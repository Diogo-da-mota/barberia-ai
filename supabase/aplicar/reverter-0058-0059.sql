-- REVERSÃO das migrations 0058 (teste sem cobrança) e 0059 (aceita_reservas na página pública).
-- Volta exatamente às versões anteriores: private.subscription_allows da 0008 e public.get_public_shop da 0012.
-- Nenhum dado é alterado. O front novo continua funcionando (sem 'aceita_reservas' a página pública age como antes).
--   Rodar SÓ se for preciso desfazer: supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/reverter-0058-0059.sql
begin;

create or replace function private.subscription_allows(p_barbershop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case s.status
      when 'trial' then s.trial_ate > now()
      when 'ativa' then true
      when 'inadimplente' then coalesce(s.periodo_fim, now()) + interval '7 days' > now()
      else false
    end
    from public.subscriptions s where s.barbershop_id = p_barbershop_id
  ), true) -- barbearia sem assinatura (legado) segue funcionando até o backfill
$$;
revoke all on function private.subscription_allows(uuid) from public, anon, authenticated;

create or replace function public.get_public_shop(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', b.id, 'nome', coalesce(b.nome_exibicao, b.nome), 'slug', b.slug, 'endereco', b.endereco, 'telefone', b.telefone, 'fuso', b.fuso,
    'descricao', b.descricao, 'cor_destaque', b.cor_destaque, 'template', b.template,
    'logo_path', (select m.storage_path from public.media_objects m where m.barbershop_id = b.id and m.kind = 'logo'),
    'capa_path', (select m.storage_path from public.media_objects m where m.barbershop_id = b.id and m.kind = 'capa'),
    'galeria', coalesce((select jsonb_agg(m.storage_path order by m.criado_em, m.id)
      from public.media_objects m where m.barbershop_id = b.id and m.kind = 'galeria'), '[]'::jsonb),
    'services', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'nome', s.nome, 'descricao', s.descricao,
        'preco_centavos', s.preco_centavos, 'duracao_min', s.duracao_min, 'imagem_path', s.imagem_path,
        'fotos', coalesce((select jsonb_agg(f.storage_path order by f.ordem, f.criado_em)
          from public.service_photos f where f.service_id = s.id), '[]'::jsonb)) order by s.nome)
      from public.services s where s.barbershop_id = b.id and s.ativo), '[]'::jsonb),
    'professionals', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'nome', p.nome, 'avatar_path', p.avatar_path, 'service_ids', coalesce((
        select jsonb_agg(ps.service_id) from public.professional_services ps where ps.professional_id = p.id), '[]'::jsonb)
      ) order by p.nome)
      from public.professionals p where p.barbershop_id = b.id and p.ativo), '[]'::jsonb)
  )
  from public.barbershops b
  where b.slug = lower(btrim(p_slug)) and b.status = 'ativo'
$$;

commit;
