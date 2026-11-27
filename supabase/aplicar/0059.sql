-- Cópia de supabase/migrations/0059_reserva_publica_disponivel.sql para o banco remoto. Página pública sabe se aceita reservas (F08).
--   Aplicar SÓ com autorização do usuário: supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0059.sql
--   O front funciona antes e depois (chave ausente = aceita). Nenhum dado é alterado.
-- Conferir depois, só leitura: select public.get_public_shop('babearia-do-tico') -> 'aceita_reservas';
begin;
-- 0059 — Página pública sabe se a barbearia aceita reservas (F08, auditoria 2026-11-26)
--
-- Problema: com a assinatura bloqueada, o cliente escolhia serviço, profissional, dia e horário e só ao confirmar
-- recebia o erro. Agora get_public_shop devolve 'aceita_reservas' (a MESMA regra do gatilho que recusa a reserva,
-- private.subscription_allows) e a página mostra "agendamento indisponível" antes de abrir a reserva.
-- O gatilho enforce_booking_subscription continua sendo a validação definitiva no servidor.
-- Só acrescenta uma chave ao JSON (quem não a lê não muda). Nenhum dado é alterado.
--
-- Como desfazer: reaplicar get_public_shop da 0012.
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
    'aceita_reservas', private.subscription_allows(b.id),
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
