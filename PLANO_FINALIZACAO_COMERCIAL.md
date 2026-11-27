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
| 3 | SMTP e autenticação | e-mails confiáveis | cadastro, confirmação, recuperação e link expirado validados com SMTP próprio | contratar provedor + DNS | pendente |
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
