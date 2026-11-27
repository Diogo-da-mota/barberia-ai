-- Cópia de supabase/migrations/0063_fila_registro.sql para o banco remoto. Central: "Na fila" só para o que sai (F12).
--   Aplicar SÓ com autorização do usuário: supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0063.sql
--   Só leitura (nenhum dado muda, nada é enviado). Front antigo: mostra 'registro' cru no resumo até o deploy.
--   Reverter: supabase/aplicar/reverter-0063.sql
begin;
-- 0063 — Central de mensagens: "Na fila" só para o que a fila envia (F12, auditoria 2026-11-26)
--
-- Cancelamento, criação, reagendamento e conclusão entram em outbox_events, mas o envio pelo WhatsApp só existe para
-- confirmação, lembretes, retorno e o link de reagendar (claim_whatsapp_outbox, 0045): o resto fica 'pendente' para
-- sempre e a tela dizia "Na fila". Agora o resumo devolve esses como 'registro' (não é falha; é funcionalidade que não
-- existe). Só leitura: nenhum dado muda, nada é enviado, a fila continua igual.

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
  select case when e.status = 'pendente' and e.canal = 'whatsapp'
              and not (e.tipo = 'reserva_confirmada' or e.tipo like 'lembrete\_%' or e.tipo like 'reativacao\_%'
        or (e.tipo = 'reserva_reagendada' and e.max_tentativas = 1)) then 'registro' else e.status end,
         count(*)
  from public.outbox_events e
  where e.barbershop_id = p_barbershop_id
  group by 1
  order by 1;
end;
$$;
commit;
