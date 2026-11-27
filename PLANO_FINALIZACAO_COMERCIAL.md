# Plano de finalização comercial — Ordem / Barberia AI

Início: 2026-11-27. Base: branch `seguranca/auditoria-run-2` (`b9cc398`, igual ao GitHub), 1398 testes, produção
`barberia-dd2xkmqrc`. Referências: `RELATORIO_FINAL_PROJETO.md`, `PLANO_CORRECAO_AUDITORIA.md`,
`Docs/PREPARACAO_COMERCIAL.md`. Uma etapa por vez; cada etapa registra status, alterações, testes, evidências,
commit, situação em produção, dependências e ações do proprietário. Ao retomar, partir do estado registrado aqui.

Status possíveis: pendente · em execução · concluída · bloqueada.

| # | Etapa | Objetivo | Aceite | Depende de | Status |
|---|---|---|---|---|---|
| 1 | Infraestrutura e segurança | Vercel e Supabase sem erros; segredos sem uso identificados | logs e rotinas sem falha; webhook v6 com evento real; lista de remoção pronta | autorização para remover | concluída (remoção aguarda autorização) |
| 2 | Restabelecer a Lara | chave válida e respostas com dados reais | 8 cenários respondidos com dados e permissões corretas | chave nova (proprietário) | pendente |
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
