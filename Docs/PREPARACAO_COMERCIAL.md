# Preparação comercial — Ordem / Barberia AI (2026-11-27)

O que já existe, o que falta e a ordem segura de ativação. Nada aqui foi ativado em produção: cobrança real, novos
envios de WhatsApp e SMTP próprio dependem de conta/credencial do proprietário e de autorização específica.

## 1. Cobrança e assinaturas

**Já existe (banco, testado: `supabase/tests/planos.test.ts`, `assinatura-sem-cobranca.test.ts`):**
- `plans`: inicial / profissional / rede, `max_profissionais`, `trial_dias`, `preco_mensal_centavos` (hoje vazio) e
  `comercial` (hoje **false** em todos: teste vencido não bloqueia, regra da 0058).
- `subscriptions`: uma por barbearia, estados `trial | ativa | inadimplente | suspensa | cancelada`, `periodo_fim`,
  `provider`, `provider_ref`.
- `billing_events` + `apply_billing_event` (só `service_role`): idempotente por `(provider, event_id)`, ignora evento fora
  de ordem, traduz `ativada | renovada | reativada → ativa`, `pagamento_falhou → inadimplente`, `suspensa`, `cancelada`,
  troca de plano com `downgrade_blocked`.
- `private.subscription_allows` (gatilhos de reserva e de profissional ativo), `get_plan_usage` e o aviso do painel
  ("Assinatura inativa…") e da página pública ("Agendamento indisponível").

**Falta (nenhum código especulativo foi escrito):**
1. Escolher o provedor (Brasil: Asaas ou Mercado Pago para Pix/boleto/cartão recorrente; Stripe se cartão internacional).
2. Edge Function `billing-webhook` (sem JWT, conferindo a assinatura do provedor com `safeEqual`/HMAC): traduz o evento
   do provedor para `apply_billing_event(provider, event_id, barbershop_id, tipo, plan_id, periodo_fim, ts)`.
3. Edge Function `billing-checkout` (gestão, `requireBarbershopManagement`): cria a assinatura no provedor e devolve o
   link de pagamento; grava `provider_ref`.
4. Preços em `plans.preco_mensal_centavos` e `comercial = true` **plano a plano, só com aprovação**.
5. Tela em Mais › Plano: "Assinar" / "Regularizar pagamento" chamando `billing-checkout`.

**Fluxo:** teste grátis → assinar → `ativada` → `renovada` todo mês → `pagamento_falhou` (inadimplente, ainda opera
durante a carência definida pelo negócio) → `suspensa` (bloqueia novas reservas e profissionais) → pagou →
`reativada` → ou `cancelada`.

**Depende do proprietário:** conta sandbox no provedor; chaves de TESTE gravadas com `! supabase secrets set …` (nunca
no chat); preços; aprovação para ativar `comercial`.

## 2. E-mails (cadastro, confirmação, recuperação)

**Já existe:** modelos `supabase/email-templates/confirmation.html` e `recovery.html` (link `token_hash` que funciona em
qualquer navegador), script `configurar_templates.py` (aplica só os modelos; o SMTP é configurado no painel do Supabase; confere o DKIM da Resend;
pede o token sem mostrar e nunca imprime segredos; backups no `.gitignore`), mensagens de limite no front
(`over_email_send_rate_limit`, `over_request_rate_limit`).

**Hoje:** SMTP padrão do Supabase (`noreply@mail.app.supabase.io`), com limite baixo por hora: insuficiente para venda.

**Depende do proprietário:**
1. Conta no Resend (ou outro SMTP) com o domínio verificado (SPF e DKIM).
2. `! python3 supabase/email-templates/configurar_templates.py` (pede o token; configura SMTP e modelos).
3. No painel do Supabase › Auth › Rate Limits: subir o limite de e-mails por hora.
4. Testar: criar conta, confirmar pelo link em OUTRO navegador; "esqueci a senha" e trocar a senha.

## 3. WhatsApp

**Já existe:** fila `outbox_events` com `dedup_key` único (sem duplicado), consentimento do cliente, limite por telefone
(0021), teto e recuo de tentativas e recuperação de envio travado (0044), revezamento entre barbearias (0045), envio pela
instância Evolution de cada barbearia, textos editáveis (confirmação, lembrete, retorno), resposta SIM/NÃO (0026–0028),
link de reagendar, e a Central mostra "Não sai pelo WhatsApp" no que a fila não envia (0063).

**Pré-condição já cumprida (2026-11-27):** os 3 avisos de cancelamento de teste da TICO foram removidos junto com as 5
reservas de teste (`supabase/aplicar/residuos-teste-tico.sql`); a fila não tem nenhum aviso pendente.

**Falta para cancelamento, reagendamento comum e conclusão (uma migration + função + tela, só com autorização):**
1. Migration: incluir os tipos em `claim_whatsapp_outbox` **apenas para eventos criados depois da ativação** (corte por
   data, para nunca disparar avisos antigos) e por barbearia (liga/desliga, começa desligado).
2. Textos padrão e editáveis desses avisos (mesmo `renderTemplate` de `_shared/messages.ts`).
3. `outbox-worker`: montar os novos textos; a 0063 (`outbox_summary`) e `sendStatus` do front passam a contar esses
   tipos como enviáveis quando a barbearia ligar.
4. Notificações: trocar "Ainda não sai pelo WhatsApp" pelo controle de ligar/desligar.
5. Testes de não duplicar (mesmo `dedup_key`) e de não enviar antigo.

**Depende do proprietário:** aprovar o texto e a ativação; responder SIM/NÃO a um lembrete real para a validação ao vivo.
