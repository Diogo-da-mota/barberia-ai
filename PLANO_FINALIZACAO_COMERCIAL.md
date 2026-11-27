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
| 4 | Finalizar WhatsApp | avisos de cancelamento, reagendamento e conclusão | sem duplicar, sem enviar antigo, desligado por padrão, testes | aprovação de textos e ativação | pendente |
| 5 | Cobrança e assinaturas | assinatura paga pelo provedor, validada no servidor | checkout sandbox, webhook autenticado, estados corretos | escolha do provedor, sandbox, preços | pendente |
| 6 | Landing Ordem | revisar a landing existente | sem promessa falsa, responsiva, SEO, links | autorização para publicar | pendente |
| 7 | Onboarding | proprietário começa sozinho | jornada de 12 passos sem obstáculo comprovado | — | pendente |
| 8 | Validação comercial | ponta a ponta com sandbox | fluxos novos + integrações validados, dados fictícios removidos | etapas 2–5 | pendente |
| 9 | Versionamento e publicação | versão final pronta | suíte, tsc, eslint, build, diffs, ordem de publicação e reversão | autorização para publicar | pendente |
| 10 | Piloto comercial | processo e indicadores | guia de entrada e indicadores com dados existentes | — | pendente |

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
