-- Diferença para o REMOTO: a 0057 JÁ está no banco (conferido em 2026-11-27: as 6 funções, a tabela
-- account_deletion_requests e professionals.desligado_em existem), mas com a versão antiga de get_leave_summary, que soma
-- "comissões a receber" só das provisionadas SEM payout_id e esconde o resto de uma comissão com repasse parcial (0062).
-- Esta diferença troca só essa função pela da 0057 corrigida. Nenhum dado muda. As outras 5 funções da 0057 já são iguais.
--   Aplicar SÓ com autorização do usuário:
--   supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/diferenca-0057-resumo-saida.sql
-- Conferir depois, só leitura: select position('repassado_centavos' in prosrc) > 0 from pg_proc where proname = 'get_leave_summary';
begin;
create or replace function public.get_leave_summary(p_barbershop_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_papel text;
  v_cards uuid[];
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select m.papel into v_papel from public.memberships m where m.barbershop_id = p_barbershop_id and m.profile_id = v_uid;
  if v_papel is null or v_papel = 'cliente' then
    return jsonb_build_object('papel', null, 'pode_sair', false);
  end if;
  select coalesce(array_agg(p.id), '{}') into v_cards
  from public.professionals p where p.barbershop_id = p_barbershop_id and p.profile_id = v_uid;

  return jsonb_build_object(
    'papel', v_papel,
    'pode_sair', v_papel in ('barbeiro', 'gerente'),
    'reservas_futuras', (select count(*) from public.bookings b
      where b.professional_id = any(v_cards) and b.status in ('pendente', 'confirmado') and b.fim > now()),
    -- a receber = comissão − já repassado das abertas (0062: o repasse parcial grava payout_id e a comissão segue aberta)
    'comissoes_a_receber_centavos', (select coalesce(sum(c.valor_centavos - c.repassado_centavos), 0) from public.commissions c
      where c.professional_id = any(v_cards) and c.status = 'provisionada'),
    'google_agenda', exists (select 1 from public.calendar_connections cc
      where cc.professional_id = any(v_cards) and cc.status <> 'desvinculado')
  );
end;
$$;
commit;
