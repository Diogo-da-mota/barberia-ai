# Plano de finalização comercial — Ordem / Barberia AI

Início: 2026-11-27. Base: branch `seguranca/auditoria-run-2` (`b9cc398`, igual ao GitHub), 1398 testes, produção
`barberia-dd2xkmqrc`. Referências: `RELATORIO_FINAL_PROJETO.md`, `PLANO_CORRECAO_AUDITORIA.md`,
`Docs/PREPARACAO_COMERCIAL.md`. Uma etapa por vez; cada etapa registra status, alterações, testes, evidências,
commit, situação em produção, dependências e ações do proprietário. Ao retomar, partir do estado registrado aqui.

Status possíveis: pendente · em execução · concluída · bloqueada.

| # | Etapa | Objetivo | Aceite | Depende de | Status |
|---|---|---|---|---|---|
| 1 | Infraestrutura e segurança | Vercel e Supabase sem erros; segredos sem uso identificados | logs e rotinas sem falha; webhook v6 com evento real; lista de remoção pronta | autorização para remover | concluída (remoção aguarda autorização) |
| 2 | Restabelecer a Lara | chave válida e respostas com dados reais | 8 cenários respondidos com dados e permissões corretas | chave nova (proprietário) | bloqueada (chave) |
| 3 | SMTP e autenticação | e-mails confiáveis | cadastro, confirmação, recuperação e link expirado validados com SMTP próprio | domínio + contratar provedor + DNS | bloqueada (domínio e conta) |
| 4 | Finalizar WhatsApp | avisos de cancelamento, reagendamento e conclusão | sem duplicar, sem enviar antigo, desligado por padrão, testes | aplicar 0066 + publicar + aprovar textos | código pronto (aguarda autorização) |
| 5 | Cobrança e assinaturas | assinatura paga pelo provedor, validada no servidor | checkout sandbox, webhook autenticado, estados corretos | escolha do provedor, sandbox, preços | aguarda escolha do provedor |
| 6 | Landing Ordem | revisar a landing existente | sem promessa falsa, responsiva, SEO, links | autorização para publicar | revisada (publicação aguarda autorização) |
| 7 | Onboarding | proprietário começa sozinho | jornada de 12 passos sem obstáculo comprovado | — | concluída (local) |
| 8 | Validação comercial | ponta a ponta com sandbox | fluxos novos + integrações validados, dados fictícios removidos | etapas 2–5 | bloqueada (2–5) |
| 9 | Versionamento e publicação | versão final pronta | suíte, tsc, eslint, build, diffs, ordem de publicação e reversão | autorização para publicar | pronta (aguarda autorização) |
| 10 | Piloto comercial | processo e indicadores | guia de entrada e indicadores com dados existentes | — | concluída |

---

## Etapa 1 — Infraestrutura e segurança

**Status:** concluída (verificação). A remoção das variáveis **aguarda autorização**.

### Vercel (2026-11-27 16:34 UTC)
- Projeto `barberia-ai` (`prj_9RePe2QnB7vqyPTHIIAOFsPyhxhY`), produção `barberia-dd2xkmqrc` (Ready), ligado ao GitHub
  com produção = `main`; a branch de auditoria não gera prévia (`git.deploymentEnabled`).
- Requisições em 12 h (limite do plano): 283 — 200 (92), 304 (190), 308 (1); **nenhuma ≥ 400**.
- Build da produção: só avisos do npm (`cache-dir`, `install-scripts` do esbuild), sem erro. Execução: site estático,
  sem funções, sem log drains, sem integrações instaladas.
- Variáveis do front: o código lê `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_MEDIA_CDN_URL` (as três
  existem em Production e Preview) e `VITE_GOOGLE_CALENDAR_ENABLED` (ausente = Google Agenda desligado, correto).
  `VITE_APP_URL`, `VITE_AWS_S3_BUCKET` e `VITE_AWS_S3_REGION` existem mas não são lidas (públicas, inofensivas).
- Ambiente Development: vazio. Variáveis compartilhadas do time (`VITE_S3_PUBLIC_BASE`, `NEXT_PUBLIC_SUPABASE_URL`,
  `NEXT_PUBLIC_SUPABASE_ANON_KEY`): ligadas a nenhum projeto.

**13 variáveis sem uso (confirmado de novo):** `DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`NEXT_AUTH_SECRET`, `NEXTAUTH_URL`, `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_WEBHOOK_SECRET`,
`WORKER_SECRET`, `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`.
- Só em Production e Preview; nenhuma por branch. Site estático (Vite só embute `VITE_*` referenciadas), sem `api/`,
  sem funções, sem integrações nem log drains. As Edge Functions leem os segredos **do Supabase** (a função `media`
  usa `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`, não `S3_*`); o n8n tem credencial própria.
- **Achado novo:** as 13 estão no tipo antigo `encrypted` (= Config): qualquer membro com acesso ao projeto lê o valor
  e o `vercel env pull` as copia. Mais um motivo para remover.

**Remoção preparada (executar só com autorização; nenhum valor é lido):**
```bash
for v in DATABASE_URL GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET NEXT_AUTH_SECRET NEXTAUTH_URL EVOLUTION_API_URL \
  EVOLUTION_API_KEY EVOLUTION_WEBHOOK_SECRET WORKER_SECRET S3_REGION S3_BUCKET_NAME S3_ACCESS_KEY_ID S3_SECRET_ACCESS_KEY; do
  vercel env rm "$v" production --yes --scope team_IhbKygppkChF5UCUc2XiFD0f
  vercel env rm "$v" preview --yes --scope team_IhbKygppkChF5UCUc2XiFD0f
done
vercel env ls --scope team_IhbKygppkChF5UCUc2XiFD0f   # conferir: só as 6 VITE_*
```
- Efeito: nenhum no site (não são lidas; não precisa novo deploy). Reversão: `vercel env add` com o valor da origem
  (a Vercel não devolve o valor depois de removido): Evolution/WORKER/Google = mesmos segredos do Supabase e dos
  painéis de origem; `DATABASE_URL` = painel do Supabase; `S3_*` = AWS IAM.
- **Ação do proprietário (AWS):** remover da Vercel não revoga a chave `S3_ACCESS_KEY_ID`. No IAM, conferir a data
  de "último uso" da chave; se não for a mesma usada pela função `media`, desativá-la.

### Supabase (2026-11-27 16:35 UTC)
- Rotinas (7 dias): `barberia-alerta-seguranca` 168/0 falhas, `barberia-alerta-resumo` 7/0,
  `barberia-limpeza-midia` 7/0, `barberia-limpeza-midia-resultado` 7/0; todas ativas.
- Fila do WhatsApp (`outbox_events`): vazia; nada pendente há mais de 1 h.
- Recebidos em 24 h: 148 `ignorado/resposta_invalida` (mensagens comuns, esperado) e 5 `ignorado/sem_correlacao`.
- **Webhook v6 com evento real:** 3 eventos depois da publicação (16:34:35, 16:34:40, 16:35:23 UTC), tratados
  normalmente. **Validação concluída.**
- **Consultas a tabelas inexistentes:** a v6 baixada do Supabase é idêntica ao repositório e não menciona
  `messaging_conversations`/`messaging_messages` (0 ocorrências) — o código que as consultava não existe mais em
  produção. A CLI v3 não lê logs; conferência opcional no painel (Logs › API, filtro `messaging_`).

**Testes:** só leitura (CLI). **Commit:** `chore(infra)` deste plano. **Produção:** nada alterado.
**Ações do proprietário:** autorizar a remoção das 13 variáveis; conferir a chave no AWS IAM.

---

## Etapa 2 — Restabelecer a Lara

**Status:** bloqueada — depende só da chave nova. Nada foi reconstruído nem alterado.

**Configuração atual (2026-11-27):**
- Uma barbearia com chave: `babearia-do-tico`, provedor OpenAI, salva em 2026-11-16, recusada (401 = chave inválida
  ou revogada). Sem instruções personalizadas salvas.
- Funções: `assistant` v6 e `ai-credentials` v5 (JWT ligado); segredo `AI_CREDENTIALS_KEY` presente.
- Ferramentas (só leitura, barbearia da sessão, token de quem está logado → RLS): `listar_agendamentos` (até 31 dias),
  `horarios_disponiveis` (`get_availability`), `faturamento` (`finance_report`: previsto, recebido, custos,
  **comissões** e resultado). Comissão **por profissional** não existe como ferramenta: a Lara deve dizer que não tem
  esse dado (cenário de pergunta não suportada).
- Custo: até 5 consultas por pergunta (`MAX_ROUNDS`), histórico de 20 mensagens, teste da chave só no card de
  Configurações e no máximo a cada 30 min; o chat não testa a chave.

**Modelo:**
- Anthropic: `claude-opus-5-5`, válido.
- OpenAI: `gpt-6-astra`. O catálogo da OpenAI lista só `gpt-6.2-astra` (sem mini/nano), mas o guia de migração da
  própria OpenAI manda usar `gpt-6-astra` → provável apelido. Sem chave válida não dá para provar: a 401 acontece
  antes de o modelo ser conferido. O teste ao salvar a chave separa "modelo indisponível" (404).
  **Se aparecer "Modelo indisponível":** trocar `OPENAI_MODEL` para `gpt-6.2-astra` (1 linha em
  `supabase/functions/_shared/assistant.ts`) e publicar `assistant` + `ai-credentials` (autorização).
- Preço Astra: US$ 8 entrada / US$ 40 saída por milhão de tokens. Estimativa: cerca de US$ 0,05 por pergunta
  (algo como 6 mil tokens de entrada em 2 rodadas e 300 de saída). Opções mais baratas da mesma família com
  ferramentas: `gpt-6.2-sol` (US$ 2/10) e `gpt-6.1-terra` (US$ 1/5). **Decisão comercial do proprietário;** nada
  foi trocado.

**Testes:** 5 arquivos, 46/46: isolamento pela barbearia da sessão (ignora a que a IA mandar), período inválido,
horários, faturamento com permissão conferida no banco, histórico, prompt com instruções e data local, erros
401/403/404/429, o chat não testa a chave.

**Ação do proprietário (a chave nunca passa pelo chat nem pelo terminal):**
1. Em platform.openai.com › API keys, gerar uma chave nova num projeto com crédito ativo (sem crédito = 429).
2. Entrar como proprietário em https://barberia-ai.vercel.app/configuracoes › card **Conexão de IA** › trocar a chave ›
   provedor OpenAI › colar › Salvar. O servidor testa com o modelo da Lara e grava cifrada; a tela mostra só o final.
3. Avisar o resultado do card (conectada / modelo indisponível / sem crédito).

**Validação depois da chave (roteiro pronto):** perguntar na Lara e comparar com o banco (consulta só leitura):
1. "Quais são os agendamentos de hoje?"
2. "Como está a agenda desta semana?"
3. "Quais horários livres amanhã para corte?"
4. "Quanto faturei este mês?"
5. "Quanto deu de comissões este mês?"
6. Pergunta não suportada ("Qual a comissão do João?" / "Qual a previsão do tempo?"): deve dizer que não tem o dado.
7. Instrução personalizada (salvar uma regra em *Instruções da Lara* e conferir que ela segue).
8. Isolamento: com duas barbearias, a resposta só traz dados da barbearia ativa; o barbeiro não vê faturamento.

**Commit:** só este registro (`docs(ai)`). **Produção:** nada alterado.

---

## Etapa 3 — SMTP e autenticação

**Status:** bloqueada para envio real (falta domínio e conta no provedor). Parte local concluída.

**Bloqueio essencial comprovado:** hoje o Auth usa o SMTP padrão do Supabase, que **só entrega a endereços da equipe
do projeto** (desde 26/09/2024; os demais recebem `email_address_not_authorized`) e manda no máximo 2 e-mails por
hora, sem garantia de entrega. Um proprietário ou cliente real que se cadastra com e-mail e senha **não recebe a
confirmação**; o login com Google funciona. Sem SMTP próprio não há venda aberta.

**Também falta um domínio da Ordem:** a Vercel só tem `agendaphoto.com.br` e `paceram.com.br` (outros projetos) e a
produção roda em `barberia-ai.vercel.app`. Remetente próprio com SPF/DKIM/DMARC exige domínio próprio.

**Comparação (preços em US$, a conferir na contratação):**

| Provedor | Custo inicial | Limite | Integração | Observação |
|---|---|---|---|---|
| **Resend** (recomendado no piloto) | grátis | 100/dia (cerca de 3 mil/mês; uma fonte de 11/2026 diz 2 mil); Pro cerca de US$ 20/mês (50 mil) | SMTP `smtp.resend.com:465`, usuário `resend`, senha = chave da API | o script do projeto já confere o DKIM dela; DNS simples |
| Amazon SES (quando crescer) | US$ 0,10 por mil (contas novas desde 07/2026 entram no plano Essentials, cerca de US$ 0,16 por mil) | sem teto prático depois de sair do sandbox | credencial SMTP do IAM | já existe conta AWS (S3); pedir saída do sandbox |
| Brevo | grátis | 300/dia, dividido com marketing; Starter cerca de US$ 9/mês | SMTP | sem vantagem sobre a Resend para e-mail de login |

**Preparado (o proprietário executa; senhas e chaves só nos painéis):**
1. Registrar um domínio da Ordem (ex.: `.com.br` no Registro.br) e apontar os nameservers para a Vercel, como os outros
   dois.
2. Criar a conta na Resend, adicionar o domínio e copiar os registros que ela mostrar. Com os nameservers na Vercel, eu
   crio os registros DNS com `vercel dns add` (com autorização):
   - MX `send` → `feedback-smtp.<região>.amazonses.com` (prioridade 10);
   - TXT `send` → `v=spf1 include:amazonses.com ~all` (SPF);
   - TXT `resend._domainkey` → chave DKIM da Resend;
   - TXT `_dmarc` → `v=DMARC1; p=none; rua=mailto:dmarc@<domínio>` (passar a `p=quarantine` depois de 2–4 semanas
     sem falhas).
3. Supabase › Authentication › Emails › **SMTP Settings**: ativar; host `smtp.resend.com`, porta 465, usuário
   `resend`, senha = chave da Resend (colar no painel), remetente `nao-responda@<domínio>`, nome **Ordem**.
4. Supabase › Authentication › **Rate Limits**: e-mails por hora = 30 (padrão com SMTP próprio; cabe no limite
   diário da Resend grátis); subir junto com o plano.
5. Modelos (já em Ordem, link `token_hash` que vale em qualquer navegador): `! python3
   supabase/email-templates/configurar_templates.py --verificar` (diagnóstico sem alterar) e depois sem `--verificar`
   para aplicar.
6. Links: Site URL e Redirect URLs já aceitam `https://barberia-ai.vercel.app/auth/callback**`. Se o app mudar para o
   domínio novo (Etapas 6/9), incluir `https://<domínio>/auth/callback**`, trocar o Site URL e o segredo `APP_URL`.

**Erros e limites no front:** já existiam mensagens para limite de envio (`over_email_send_rate_limit`,
`over_request_rate_limit`), e-mail não confirmado e link vencido (`otp_expired` → "link expirado"). **Corrigido:**
`email_address_not_authorized` (destinatário recusado pelo SMTP padrão) caía na mensagem genérica; agora diz que o
e-mail de confirmação não pôde ser enviado e sugere o Google.

**Testes:** TDD (falhou antes, passa depois); `src/features/auth`: 5 arquivos, 127/127; ESLint limpo.

**Validação depois do SMTP** (só com endereços de teste autorizados pelo proprietário, ex.: apelidos `+teste` do
e-mail dele):
1. cadastro de proprietário;
2. cadastro de cliente na porta da barbearia;
3. confirmação de e-mail aberta em outro navegador;
4. login depois da confirmação;
5. recuperação de senha;
6. link vencido (pedir dois e usar o primeiro);
7. máscara de telefone no cadastro;
8. navegador sem sessão.

**Commit:** `feat(auth)`. **Produção:** nada alterado (a mensagem nova sai na próxima publicação do front).
**Ações do proprietário:** escolher o domínio, criar a conta na Resend, colar a chave no painel do Supabase e
autorizar a criação dos registros DNS.

---

## Etapa 4 — Finalizar WhatsApp

**Status:** código pronto e testado localmente; **aguarda autorização** para aplicar a 0066 e publicar o front. Nada
foi enviado e nada mudou em produção.

**O que já funcionava (investigado):**
- Fila chamada pelo n8n cerca de 28 mil vezes desde 03/11 (`pg_stat_statements`), perto de 1 por minuto.
- Enviados: confirmação (texto editável), lembretes (editável, com SIM/NÃO), retorno do cliente (editável, começa
  desligado) e **reagendamento** (todo reagendamento é gravado com `max_tentativas = 1`, que a fila envia, com texto
  próprio).
- Resposta SIM/NÃO: 0026–0028 (presença, NÃO pergunta se quer reagendar, link de reagendar).
- Garantias: `dedup_key` único por evento; consentimento do cliente na reserva; limite de 8 avisos por telefone em
  24 h (0021); teto de tentativas e recuo (0044); revezamento entre barbearias (0045); instância Evolution de cada
  barbearia; sem WhatsApp conectado o evento fica `bloqueado / canal_nao_configurado`; `outbox_events` no Realtime
  (as telas se atualizam).
- Fila em produção: **vazia** (nenhuma mensagem antiga ou de teste aguardando).

**O que faltava:**
- Cancelamento e conclusão: entravam na fila e tinham texto padrão, mas a fila não os enviava (ficavam "registro").
- A tela dizia "Reagendamento: ainda não sai pelo WhatsApp", o que estava **errado**.

**Alterações (mínimas):**
- `0066_avisos_cancelamento_conclusao.sql`:
  - `barbershops.aviso_cancelamento_desde` / `aviso_conclusao_desde` (null = desligado, **padrão**);
  - `save_extra_notices` (só gestão; ligar de novo mantém a data; desligar e religar começa um corte novo);
  - `claim_whatsapp_outbox` = a da 0045 + limpeza que cancela com `aviso_desligado` o que não pode sair (aviso
    desligado ou evento anterior à ativação; **nunca dispara aviso antigo**) + os dois tipos na regra;
  - `outbox_summary` com a mesma regra.
- Cópias: `aplicar/0066.sql` e `aplicar/reverter-0066.sql`, testadas em PGlite (reverter remove tudo e reaplicar
  funciona).
- Front:
  - Mensagens › Notificações: chaves reais de Cancelamento e Atendimento concluído; Reagendamento como "Sai sempre"
    (chave ligada e bloqueada); sem a 0066 no banco, os dois aparecem como "Ainda não sai pelo WhatsApp".
  - `sendStatus` e o motivo "O aviso estava desligado na barbearia quando aconteceu".
- O `outbox-worker` **não muda**: os textos já existiam em `buildMessage`.

**Textos que sairão (aprovar):**
- Cancelamento: "Olá, {nome}! Sua reserva em {barbearia} foi cancelada. {serviço} com {profissional}, {dia} às
  {hora}. Endereço: …"
- Conclusão: "Olá, {nome}! Obrigado pela visita a {barbearia}! Até a próxima."

**Testes:**
- `avisos-whatsapp.test.ts` (novo, 5 casos):
  - desligado por padrão e cancelado na fila;
  - só a gestão da própria barbearia liga;
  - só sai o que aconteceu depois da ativação, uma vez, para a reserva certa e pela instância da barbearia;
  - ligar de novo mantém a data e desligar volta a cancelar;
  - sem consentimento não sai; outra barbearia não é afetada.
- Atualizados: `fila-registro` (regra igual nas duas funções), `domain` e `Messages` (chaves reais e gravação),
  `migracoes` (52 migrations e sem deriva).
- Total: 17 arquivos de mensagens, fila, ajustes e migrations, 238/238; tsc e ESLint limpos.

**Ordem de publicação:**
1. `aplicar/0066.sql`;
2. front;
3. ligar os avisos numa barbearia de teste com WhatsApp conectado;
4. cancelar e concluir uma reserva de um destinatário de teste autorizado;
5. conferir em Mensagens.

**Ações do proprietário:**
- autorizar a 0066 e a publicação do front;
- aprovar os dois textos;
- indicar o número de teste autorizado;
- responder SIM/NÃO a um lembrete real (pendência anterior).

---

## Etapa 5 — Cobrança e assinaturas

**Status:** análise e recomendação prontas; **aguarda a escolha do provedor** (a integração específica não foi escrita).

**Já existe no banco (reutilizar, testado em `planos.test.ts` e `assinatura-sem-cobranca.test.ts`):**
- `plans` com `comercial = false` em todos, e o teste vencido não bloqueia (0058);
- `subscriptions` (uma por barbearia, estados `trial | ativa | inadimplente | suspensa | cancelada`, `provider`,
  `provider_ref`, `periodo_fim`);
- `billing_events` + `apply_billing_event` (só `service_role`): idempotente por `(provider, event_id)`, ignora evento
  fora de ordem, `downgrade_blocked`;
- `private.subscription_allows`, que bloqueia reserva nova e profissional ativo sem apagar nada (o histórico fica);
- `get_plan_usage`, o aviso do painel e "Agendamento indisponível" na página pública (0059).

**Comparação** (condições públicas de 11/2026; confirmar na contratação):

| | Asaas | Mercado Pago | Stripe |
|---|---|---|---|
| Recorrência | assinatura com Pix, boleto ou cartão | `preapproval` só com cartão ou saldo MP | Billing com cartão; Pix recorrente anunciado em 04/2026, mas a própria documentação ainda se contradiz |
| Pix Automático | sim, sem custo extra (exige CNPJ ativo há 6 meses) | não na API de assinaturas | em implantação |
| Taxas publicadas | Pix/boleto cerca de R$ 1,99 (promoção R$ 0,99 por 3 meses); cartão cerca de 2,99% + R$ 0,49 | cartão cerca de 4,49% (página sem data) | sem tabela oficial nas buscas; IOF por cobrança no Pix recorrente |
| Sandbox | sim (`sandbox.asaas.com`) | sim (usuários de teste) | sim (modo teste) |
| Webhook | eventos de pagamento e assinatura, com token próprio no cabeçalho | Webhooks/IPN | assinatura HMAC |
| Encaixe no projeto | eventos mapeiam direto em `apply_billing_event` | sem Pix recorrente: pior para barbearias | melhor fora do Brasil; mais peças para Pix e boleto |

**Recomendação: Asaas.** Os clientes são barbearias brasileiras, e o Asaas é o único dos três com Pix, boleto e cartão
na mesma assinatura e com Pix Automático já disponível. Tem as menores taxas publicadas para Pix e boleto e um sandbox
completo. Os eventos dele traduzem quase 1:1 para o que o banco já entende:
- confirmado/recebido → `ativada`/`renovada`;
- vencido → `pagamento_falhou`;
- assinatura removida → `cancelada`;
- pago depois de vencido → `reativada`.

Mercado Pago fica atrás por não ter Pix na assinatura. Stripe só compensa se houver clientes fora do Brasil.

**Plano depois da escolha (mínimo):**
1. Edge Function `billing-webhook` (sem JWT; token conferido com `safeEqual`): traduz o evento e chama
   `apply_billing_event`, que já é idempotente.
2. Edge Function `billing-checkout` (só gestão): cria cliente e assinatura no provedor, devolve o link de pagamento e
   grava `provider_ref`. A liberação **nunca** vem do retorno do checkout: só do webhook validado.
3. Mais › Plano: "Assinar" ou "Regularizar pagamento" chamando o checkout; o estado vem da `subscriptions`.
4. Testes: tradução de eventos, evento repetido, fora de ordem, recusado, vencido, cancelado, reativado e token
   inválido; ponta a ponta só no sandbox.
5. Nenhum dado de cartão passa pelo app (página do provedor). `comercial = true` e preços só com aprovação.

**Decisões do proprietário:**
- escolher o provedor;
- criar a conta sandbox e gravar as chaves de teste com `! supabase secrets set …` (nunca no chat);
- definir preços por plano, período de teste e carência da inadimplência.

**Commit:** este registro (`docs(billing)`). **Produção:** nada alterado.

---

## Etapa 6 — Landing Ordem

**Status:** revisada e corrigida localmente; **publicação aguarda autorização** (e deve vir depois do SMTP, ver
abaixo).

**Revisado:**
- Identidade Ordem: `index.html`, landing e e-mails. "Barberia" só aparece em comentário de CSS.
- Imagens: 6, todas com `alt`; a de compartilhamento tem 243 KB.
- Títulos: 1 `h1`, seções em `h2` (`SectionHead`), cartões em `h3`.
- Links: `/acesso`, `/dashboard` e o pop-up de criar conta.
- Promessas: cada item do texto confere com o que o produto faz (lembrete com SIM/NÃO depois de conectar o WhatsApp,
  reserva única por profissional, área do cliente, financeiro e comissões). Sem preços, números ou depoimentos (o
  teste proíbe).

**Corrigido:**
- Compartilhamento:
  - `og:image` relativa (WhatsApp e Facebook não mostravam a imagem) → absoluta, com largura, altura e descrição
    (conferida vendo a imagem);
  - incluídos `og:site_name`, `og:locale`, `twitter:card` e `theme-color` (`--lp-ground`).
- `public/robots.txt` (não existia): libera a landing e as páginas das barbearias e bloqueia painel, login e áreas
  privadas. Cada rota vai com `$` e `/`, porque um `Disallow` só por prefixo bloquearia uma barbearia `/sitebarber`.
- "PIX, dinheiro e cartão" → "Registro de PIX, dinheiro e cartão": o app registra pagamentos, não cobra online.
- Marca antiga que o usuário lia:
  - o prompt da Lara dizia "assistente virtual da Barberia AI";
  - o evento do Google Agenda dizia "agendado pelo Barberia AI";
  - os dois passam a dizer Ordem. Valem quando `assistant` e `outbox-worker` forem publicados junto com a marca.

**Testes:** landing e rotas 28/28; Lara e calendário 25/25 (TDD no prompt); build com `robots.txt` e 9 marcações
`og:`.

**Pendências e dependências (registradas, não implementadas):**
1. **Publicar só depois do SMTP:** a landing diz "crie uma com e-mail e senha", e hoje o e-mail de confirmação não
   chega a quem não é da equipe (Etapa 3).
2. **Domínio:** `og:image` aponta para `barberia-ai.vercel.app`; trocar quando houver domínio da Ordem.
3. **Planos:** sem seção de preços até o proprietário definir os valores (Etapa 5); nada inventado.
4. **Prévia ao compartilhar o link de uma barbearia:** o site é uma SPA, e os robôs do WhatsApp e do Instagram não
   rodam JavaScript; o link `/:slug` mostra a prévia da plataforma, não a da barbearia. Resolver exige um Routing
   Middleware na Vercel que monte o `og:` por endereço (melhoria; aguarda decisão).
5. **Desempenho:** o JavaScript é um arquivo só (1,5 MB; 432 KB compactado), e a landing baixa o painel inteiro.
   Dividir as telas do painel com `React.lazy` reduziria a primeira carga (melhoria; aguarda decisão).
6. **Conferência visual e responsiva:** o Playwright não está instalado, e a extensão do Chrome não alcança
   `localhost`. Precisa de uma prévia protegida da Vercel (pela CLI, sem `--prod`; com autorização) ou da conferência
   pelo proprietário.
7. Chaves internas com o nome antigo ficam: `barberia:accent` e `barberia-auth-*` (trocar desconectaria todos) e os
   nomes dos projetos na Vercel e no Supabase.

**Commit:** `feat(branding)`. **Produção:** nada alterado.

---

## Etapa 7 — Entrada de novas barbearias

**Status:** concluída localmente (sem migration). A conferência no navegador fica para a Etapa 8.

**Jornada (pelo código):**

| # | Passo | Situação |
|---|---|---|
| 1 | Conhecer pela landing | ok (Etapa 6) |
| 2 | Criar conta | ok: pop-up `/painel/criar-conta`, Google ou e-mail |
| 3 | Confirmar e-mail | **bloqueado pelo SMTP** (Etapa 3); o Google funciona |
| 4 | Cadastrar barbearia | ok: conta sem vínculo vê "Criar barbearia" (`/barbearias/nova`) |
| 5 | Serviços | ok: estado vazio "Nenhum serviço cadastrado" |
| 6 | Profissionais | ok: estado vazio "Nenhum profissional cadastrado" |
| 7 | Horários | **obstáculo comprovado** (abaixo) |
| 8 | Comissões | opcional para a 1ª reserva; Financeiro › Comissões |
| 9 | Personalizar a página | ok: Meu site (5 modelos, logo, capa, cores) |
| 10 | Compartilhar o link | ok: Meu site tem "copiar link"; Início tem "Ver meu site" |
| 11 | Primeira reserva | ok depois de 5–7 (testes de reserva existentes) |
| 12 | Assinatura | consulta em Mais › Plano; contratação depende da Etapa 5 |

**Obstáculo comprovado:**
- Um profissional novo nasce **sem horário**: `working_hours` só é gravada ao salvar a aba Horários da Equipe.
- Sem horário, a página pública não abre nenhuma vaga.
- Nada no painel indicava isso: o Início só tinha atalhos.

**Correção mínima:**
- Cartão **Primeiros passos** no Início, só para a gestão (`SetupSteps`). Mostra o que falta (serviço ativo,
  profissional ativo com serviço, horário de um profissional ativo), com "Abrir" para a tela de cada passo, e **some**
  quando os três estão feitos.
- Usa as mesmas consultas de Serviços e Equipe (cache compartilhado) e os horários que o Início já buscava.
- Correção junto: salvar horários não atualizava `["shop-hours"]`, então a ocupação do Início e das Análises ficava
  até 5 min com o valor antigo. Agora `WorkingHours` invalida essa consulta.

**Testes:** TDD em `home.test.tsx` (3 casos novos: mostra só o que falta com o caminho certo, some quando completo,
não aparece fora da gestão); `src/features/home` e `booking/components` 41/41; tsc limpo; ESLint sem avisos novos
(os 3 de `WorkingHours.tsx` já existiam).

**Commit:** `fix(onboarding)`. **Produção:** nada alterado.

---

## Etapa 8 — Validação comercial de ponta a ponta

**Status:** bloqueada. Os fluxos novos dependem de:
- chave da Lara (2);
- SMTP e domínio (3);
- 0066 aplicada e front publicado (4);
- provedor de cobrança e sandbox (5).

**Já validado (local):** 1408 testes, incluindo os 10 novos desta missão.

**Roteiro pronto para quando os bloqueios caírem** (dados fictícios, sandbox, destinatários de teste autorizados):
1. Proprietário cria a barbearia.
2. Primeiros passos.
3. Plano em sandbox.
4. Convite do barbeiro.
5. Cadastro do cliente com e-mail confirmado.
6. Reserva.
7. Confirmação e lembrete pelo WhatsApp com SIM/NÃO.
8. Conclusão (aviso de conclusão ligado).
9. Pagamento a confirmar e confirmado.
10. Comissão disponível e repasse.
11. Renovação, falha, regularização e cancelamento no sandbox.
12. Isolamento entre duas barbearias e a sincronização ao vivo.
13. Limpeza: remover a barbearia fictícia e as contas de teste com conferência em transação, como em
    `aplicar/pentest-limpeza.sql`, preservando o histórico legítimo.

**Pendências anteriores:**
- primeiro repasse real acompanhado;
- celular real;
- cadastro e recuperação por e-mail (depende do SMTP);
- SIM/NÃO real;
- Lara.

---

## Etapa 9 — Versionamento e publicação final

**Status:** versão local pronta e validada; **nada publicado, sem push**. Aguarda autorização.

**Validação final (2026-11-27):**
- tsc: 0 erros;
- ESLint: 0 erros (26 avisos antigos, nenhum novo);
- **1408/1408 testes em 115 arquivos**;
- build ok;
- diff desde `b9cc398`: 27 arquivos, nenhum segredo nem arquivo sensível; uma migration nova (0066) com cópia, reversão
  e teste de deriva;
- logs: Vercel com 0 respostas ≥ 400 em 12 h; Supabase com 0 falhas de rotina em 24 h e fila vazia.

**Commits da missão** (branch `seguranca/auditoria-run-2`, à frente do GitHub):

| Commit | Mensagem |
|---|---|
| `cabdd7a` | chore(infra): plano de finalização comercial e verificação da Etapa 1 |
| `ca93d85` | docs(ai): Etapa 2 — estado da Lara, modelo e roteiro de validação |
| `7efe51d` | feat(auth): mensagem clara quando o e-mail de confirmação é recusado |
| `723f04b` | feat(whatsapp): avisos de cancelamento e conclusão, desligados por padrão |
| `c4b64ce` | docs(billing): Etapa 5 — estrutura existente, comparação e recomendação (Asaas) |
| `a7f40e7` | feat(branding): compartilhamento, robots.txt e marca Ordem na Lara e no calendário |
| `000d5c6` | fix(onboarding): primeiros passos no Início e horários atualizados na hora |
| `c9bca76` | docs(piloto): processo de entrada e indicadores do piloto comercial |
| (último) | docs(release): Etapas 8–9 e relatório final comercial |

**Ordem de publicação** (cada passo só com autorização):
1. Remover as 13 variáveis da Vercel (independente).
2. Domínio, DNS e SMTP (proprietário); depois o script dos modelos de e-mail.
3. `supabase/aplicar/0066.sql`.
4. Front, de uma **cópia limpa** (sem `.env`): `vercel deploy --prod --yes --scope team_IhbKygppkChF5UCUc2XiFD0f`.
   Decidir antes se a landing Ordem entra (depende do SMTP). Se não entrar, publicar só os arquivos das Etapas 3, 4 e
   7, como nas etapas da auditoria.
5. Funções:
   - `assistant` e `ai-credentials` (`--use-api`, JWT mantido);
   - `outbox-worker` (`--use-api --no-verify-jwt`; hoje `verify_jwt` false, e o n8n depende disso).
   Só mudam textos da marca.
6. Push da branch (não gera prévia nem produção: `git.deploymentEnabled`).
7. Merge na `main`: publica produção pela integração com o GitHub. **Só com autorização**, e depois de 1–5.
8. Depois de cada passo: logs da Vercel (≥ 400), rotinas, fila, e o fluxo alterado na tela.

**Reversão:**
- Front: promover o deploy anterior (`barberia-dd2xkmqrc`) com `vercel promote` / `vercel rollback`.
- 0066: `aplicar/reverter-0066.sql`, testada em PGlite. O front novo funciona sem ela.
- Funções: publicar de novo a versão do commit anterior.
- Variáveis: `vercel env add` com o valor da origem (a Vercel não devolve o valor).
- Merge: `git revert` do merge na `main`.

---

## Etapa 10 — Preparar o piloto comercial

**Status:** concluída. `Docs/PILOTO_COMERCIAL.md` cobre:
- cadastro, configuração, profissionais, WhatsApp, reservas, plano, suporte e acompanhamento;
- os indicadores em `Docs/indicadores-piloto.sql` (só leitura, testada em produção): barbearias cadastradas e ativas,
  agendamentos, concluídos, cancelamentos e faltas, assinaturas, falhas operacionais e retenção.

Nenhum sistema novo de analytics. **Ação do proprietário:** definir o canal oficial de suporte e o prazo de resposta.

---

## Relatório final

`RELATORIO_FINAL_COMERCIAL.md`. Veredito: **ainda não pronto para comercialização**. Bloqueios essenciais: SMTP
próprio, provedor de cobrança, Vercel Pro (o Hobby não permite uso comercial) e domínio próprio. Pronto para piloto
acompanhado.

---

## Publicação autorizada (2026-11-27) — situação

Autorizado pelo proprietário: aplicar a 0066, publicar o front **sem** a landing Ordem e fazer o push. A cobrança fica
para depois. A remoção das variáveis da Vercel não foi respondida e segue pendente (nada removido).

- **0066 e front: pausados.** No momento de aplicar, a CLI do Supabase estava conectada a **outra conta** (a lista de
  projetos mostra só um projeto de outra organização; o projeto `hbkbdqctelembzqiptpi` responde 403). O agente não
  troca o login.
- O front **não** vai antes da 0066: sem ela no banco, o front novo mostraria como "Na fila" cancelamentos que o banco
  atual nunca envia.
- **Para retomar:**
  1. `! supabase login` com a conta dona do projeto;
  2. conferir que a fila e o resumo no remoto ainda são as versões da 0045/0063 (md5 no `PLANO`, Etapa 4);
  3. `supabase/aplicar/0066.sql`;
  4. front da cópia limpa só com os arquivos das Etapas 3, 4 e 7;
  5. logs e telas.
- **Push:** feito (abaixo).
