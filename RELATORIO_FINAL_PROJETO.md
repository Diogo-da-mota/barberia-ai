# Relatório final do projeto — Barberia AI / Ordem

Data: 2026-11-27. Consolida a auditoria completa (Etapas 1–5), as correções residuais (N1–N7) e a missão final
(estabilização, Vercel/Supabase, preparação comercial, qualidade e commits). Detalhes por etapa, evidências e
comandos estão em `PLANO_CORRECAO_AUDITORIA.md` e em `evidencias/auditoria-completa/`.

## 1. O que foi corrigido

| Área | Achados | Correção |
|---|---|---|
| Acesso e assinatura | F01, F02, F08, F10 | login Google (configuração do Supabase); teste vencido não bloqueia plano não comercial (0058); página pública avisa "Agendamento indisponível" antes (0059); aviso de assinatura no painel |
| Sincronização | F05, F06, N1–N3 | lista única de consultas operacionais e um canal Realtime por sessão (0060); sinais para exclusões, bloqueios, regras e ganhos do barbeiro (0064/0065); CSP com o WebSocket |
| Financeiro | F04, F09, F13, F20, N5 | "Recebido" com fonte única (0061); comissão prevista × liberada pelo pagamento, repasse parcial, totais no banco (0062); arredondamento validado; mensagem do estorno |
| Várias barbearias | F03 | ordem fixa, escolha guardada por conta, seletor no cabeçalho |
| Lara | F07 | teste da chave com a mesma chamada da Lara, causa real do erro, estado real no card (sem custo extra) |
| WhatsApp | F11, F12, F18 | F11 não era defeito; fila mostra "Não sai pelo WhatsApp" (0063); número com o 9; webhook sem código morto |
| Interface | F14, F15, F16, F19, N7 | aviso do formulário; espaço do botão da Lara; F16 falso positivo; máscara no cadastro; `/acesso` com sessão |
| Infra/qualidade | — | testes nunca acessam a rede; 0065 (exclusão de barbearia com bloqueio/regra); limpeza de dados de teste e pentest |

## 2. Validado em produção

Reserva nova chega ao painel em 1,37–1,46 s e o cancelamento em 0,95 s; barbeiro recebe em 0,71 s; financeiro entre
sessões 0,74–1,43 s; Meus ganhos ao vivo 0,45–0,56 s; despesa excluída 0,83 s; bloqueio 0,66–0,83 s; regra
0,44–0,61 s; 1 canal por sessão (troca = 1 saída + 1 entrada); 2–3 consultas por evento; isolamento do barbeiro (0
consultas ao sinal da dona); limpeza de sinais após 1 hora; ciclo completo (reserva → conclusão → pagamento parcial →
comissão liberada → repasse → relatórios: Receita R$ 73,33 = Início = Análises); aviso de assinatura; celular (500 px);
segurança (visitante recusado em 20 tabelas e 5 funções; CSP sem violações); exclusão de barbearia fictícia com
bloqueio e regras (0065).

## 3. Vercel

- Projeto `barberia-ai` (time `diogo-goncalves-projects-a28c0561`), CLI 65.9.0, conta `diogo-da-mota`.
- Produção: `barberia-dd2xkmqrc` (Ready). Últimos 20 deploys: 19 Ready, 1 Error (18/11 — faltava
  `_shared/messages.ts` na cópia; resolvido).
- Requisições das últimas 12 h (limite do plano gratuito): 318 — 200 (106), 304 (211), 308 (1, redirecionamento
  antigo esperado); **nenhuma 4xx/5xx**. Sem funções serverless (site estático): não há logs de execução.
- Build: ok; avisos inofensivos do npm; bundle de 1,49 MB (428 KB gzip) num arquivo só.
- Bundle publicado sem segredos (sem URL de banco, service role, segredo do Google etc.).
- **Achado (conferido no encerramento, seção 17):** 13 variáveis de servidor configuradas e não usadas — as 9 já
  listadas (`DATABASE_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_AUTH_SECRET`, `NEXTAUTH_URL`,
  `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_WEBHOOK_SECRET`, `WORKER_SECRET`) e mais 4 que tinham ficado
  de fora (`S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`). Não vão para o navegador, mas
  são segredos guardados sem necessidade. **Não removidas** (decisão do proprietário).

## 4. Supabase

- Segurança (equivalente aos Security Advisors, por SQL): todas as tabelas públicas com RLS; 6 com RLS sem política
  e sem acesso de usuário (só servidor, de propósito); todas as funções `security definer` com `search_path` fixo;
  visitante lê só `plans`; nenhuma view com permissão elevada.
- Desempenho: banco de 17 MB, cache 100%, nenhuma consulta longa, bloqueio ou espera. 34 chaves estrangeiras sem
  índice (aviso informativo; sem efeito no volume atual).
- Rotinas: 4 crons sem nenhuma falha em 7 dias; chamadas do banco às Edge Functions com 200; alertas enviados.
- Fila do WhatsApp: sem pendentes, presos ou falhas. Respostas: ~100 mensagens comuns/dia registradas como
  "ignoradas" (sem texto nem telefone; não afetam o limite por minuto).
- Órfãos: só o lançamento de R$ 100 de 07/11 no razão (anterior à auditoria; mantido como histórico).
- **Não acessível pela CLI v3:** logs de Auth, Edge Functions e banco e os Advisors oficiais (painel).
- **Achado:** a 0057 já estava aplicada (fora desta auditoria); só `get_leave_summary` estava na versão antiga (sem
  repasse parcial). **Corrigido em 2026-11-27** com `supabase/aplicar/diferenca-0057-resumo-saida.sql` (seção 17).

## 5. Erros corrigidos × ainda existentes

- Corrigidos e no ar: todos os da seção 1, exceto os itens abaixo.
- **Ainda existentes:** chave da Lara recusada pela OpenAI (401). A `get_leave_summary` (0057) e o código morto do
  `evolution-webhook` foram corrigidos em produção no encerramento (seção 17).

## 6. Migrations

- No remoto (aplicadas por arquivo, com autorização): 0058, 0059, 0060, 0061, 0062, 0063, 0064, 0065; 0057 também
  (fora da auditoria). O `schema_migrations` remoto registra só 9 versões antigas — divergência histórica conhecida;
  o estado real foi conferido objeto a objeto e nenhuma migration antiga foi reexecutada.
- Preparada, não aplicada: `aplicar/diferenca-0057-resumo-saida.sql`.

## 7. Testes

- Suíte: **114 arquivos / 1398 testes, 0 falhas, 0 erros não tratados**; `tsc -b` 0; `eslint` 0 erros e 26 avisos
  (todos `react-refresh/only-export-components`, só recarregamento em desenvolvimento; corrigir exigiria separar
  arquivos sem ganho em produção); build ok.
- Nenhum teste acessa a rede (conferido: zero tentativas; trava permanente em `src/tests/setup.ts`).
- Cada um dos 11 commits de código compila sozinho (`tsc -b --force`); o último passa a suíte inteira isolado do
  diretório de trabalho.

| Item | Situação |
|---|---|
| Fluxos de reserva, financeiro, comissões, repasses, despesas, sincronização, permissões | Aprovado |
| 0065 em produção | Aprovado |
| Máscara no cadastro em tela sem sessão | Bloqueado (sessões abertas; teste automatizado aprovado) |
| Lara respondendo com dados reais | Bloqueado (chave recusada) |
| E-mail (cadastro/recuperação) | Bloqueado (caixa de e-mail do proprietário) |
| SIM/NÃO do WhatsApp ao vivo | Bloqueado (resposta pelo celular) |
| Celular real | Bloqueado (testado a 500 px no navegador) |
| Cobrança | Não aplicável (não implementada; preparação documentada) |

## 8. Segurança

RLS em todas as tabelas, funções com `search_path` fixo, visitante sem acesso a dados, CSP valendo (com o WebSocket
só do projeto), bundle sem segredos, chaves de IA cifradas no servidor, testes sem rede. Pendente: remover as 13
variáveis de servidor não usadas da Vercel.

## 9. Desempenho

Banco pequeno e saudável (cache 100%); sincronização sem polling e com 2–3 consultas por evento. Pontos para crescer:
bundle único de 1,49 MB (dividir por rota), índices nas chaves estrangeiras mais consultadas, limpeza periódica das
respostas "ignoradas" do WhatsApp.

## 10. Funcionalidades

- **Operacionais:** página pública e reserva; painel (agenda, clientes, serviços, equipe, financeiro com pagamentos,
  comissões, repasses e despesas, análises, mensagens, site, configurações, mais); área do cliente; várias barbearias;
  WhatsApp (confirmação, lembretes, retorno, SIM/NÃO, reagendar); alertas; limpeza de mídia; sincronização ao vivo.
- **Incompletas:** cobrança real; SMTP próprio; avisos de cancelamento/reagendamento/conclusão pelo WhatsApp; Lara
  (depende da chave). Preparação em `Docs/PREPARACAO_COMERCIAL.md`.

## 11. Pendências que dependem do proprietário

1. Trocar a chave da OpenAI (Configurações › Assistente) e ver a Lara responder.
2. SMTP próprio (Resend com SPF/DKIM) + `! python3 supabase/email-templates/configurar_templates.py`; subir o limite de
   e-mails no painel; testar cadastro e recuperação em outro navegador.
3. Responder SIM/NÃO a um lembrete real; conferir em Mensagens.
4. Conferir o painel num celular e a máscara do cadastro sem sessão aberta.
5. Acompanhar o primeiro atendimento real pago e repassado.
6. Remover as 13 variáveis de servidor não usadas da Vercel (lista na seção 3).
7. Autorizar a publicação da landing Ordem e o merge na `main` (0057, webhook e push já feitos: seção 17).
8. Escolher o provedor de cobrança, criar a conta sandbox e aprovar preços/ativação.

## 12. Commits (branch `seguranca/auditoria-run-2`, enviada ao GitHub em 2026-11-27)

| Hash | Commit |
|---|---|
| `3c7017f` | feat(db): migrations 0058–0065 da auditoria, aplicação, reversão e testes |
| `6da8e00` | chore(ops): scripts de limpeza dos dados de teste da auditoria |
| `c2abd0f` | fix(sync): sincroniza reservas, dinheiro e mensagens entre telas e sessões (F05, F06) |
| `16873ec` | fix(finance): comissão liberada pelo pagamento, totais no banco e mensagens (F09, F20, N5) |
| `93d6e30` | feat(painel): escolha da barbearia ativa, aviso de assinatura e espaço da Lara (F03, F10, F15) |
| `a723c56` | fix(booking): reserva indisponível avisada antes e porta do cliente já conectado (F08, F16, N7) |
| `4fc0525` | fix(lara): estado real da chave de IA e causa do erro do provedor (F07) |
| `80d8d65` | fix(whatsapp): fila sem "Na fila" falso, número com o nono dígito e webhook sem código morto (F12, F18) |
| `32d6b4c` | fix(ui): aviso do formulário de serviço some ao corrigir e máscara no cadastro (F14, F19) |
| `a44d819` | test: testes nunca acessam a rede |
| `9aa77e3` | feat(branding): identidade visual Ordem e nova landing (não publicada) |
| `900a05f` | docs(audit): plano, relatórios, evidências e preparação comercial |
| `2ea5ccc` | chore(vercel): sem prévia automática da branch de auditoria |
| (último) | docs: encerramento técnico (0057, webhook, logs, segredos e push) |

Os arquivos que misturavam marca e auditoria (`Shell.tsx`, `Shell.test.tsx`, `Home.tsx`, `PublicShop.tsx`) entraram
primeiro na versão publicada (só auditoria) e depois, no commit da marca, com o restante.

## 13. Situação final do Git

Todas as alterações do aplicativo estão versionadas. Ficaram fora, de propósito: `.agents/`, `skills-lock.json` e as
pastas `.aider-desk/`, `.continue/`, `.cortex/`, `.kimchi/`, `.trae/`, `skills/` (configuração local das ferramentas de
agente do proprietário; as pastas estão vazias ou são atalhos). Nenhum `.env`, cache, `node_modules` ou `dist`.
A branch `seguranca/auditoria-run-2` foi enviada ao GitHub (igual à local, 14 commits depois de `ded7cb8`); a `main`
não foi alterada.

## 14. Produção × repositório

- No repositório e **não** em produção: a marca e a landing Ordem (`9aa77e3`); a trava de rede (só testes); a
  documentação. O `evolution-webhook` (v6) e a `get_leave_summary` estão em produção desde 2026-11-27.
- Front em produção (`barberia-dd2xkmqrc`) = código dos commits até `32d6b4c`, sem a marca.

## 15. Publicação e reversão

- Front: cópia limpa (sem `.env`), `vercel deploy --prod --yes --scope team_IhbKygppkChF5UCUc2XiFD0f`; reverter
  promovendo o deploy anterior (`barberia-p1llg2q3b` antes das correções residuais).
- Banco: `supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/<arquivo>.sql`; reversões em
  `supabase/aplicar/reverter-*.sql` (a da 0062 recusa se houver repasse parcial).
- Funções: `supabase functions deploy <nome> --use-api --remote=hbkbdqctelembzqiptpi --yes`; reverter publicando a
  versão do commit anterior.
- Push: a Vercel está ligada ao GitHub com produção = `main`. Push em outra branch gera só prévia; a
  `seguranca/auditoria-run-2` não gera nenhuma (`git.deploymentEnabled`, `2ea5ccc`). Merge na `main` publica: só com
  autorização.

## 16. Prontidão

**Pronto para piloto controlado** com poucas barbearias acompanhadas: os fluxos centrais funcionam de ponta a ponta,
com dados coerentes, sincronização ao vivo e isolamento comprovado. **Ainda não para comercialização aberta:** faltam
cobrança real, SMTP próprio, validação dos e-mails, a chave da Lara e (desejável) os avisos de cancelamento e
reagendamento pelo WhatsApp.

## 17. Encerramento técnico (2026-11-27, autorizado)

| Item | Resultado |
|---|---|
| Correção da 0057 | `diferenca-0057-resumo-saida.sql` aplicada. `get_leave_summary` com repasse parcial; código idêntico ao da migration (md5); 1 versão; `security definer`; `authenticated` executa e visitante não. Testes de saída e exclusão: ok. |
| Webhook do WhatsApp | `evolution-webhook` v6 (`verify_jwt` desligado, confere o próprio segredo). A v5 baixada = código antes de `80d8d65`; só saíram as 163 linhas que gravavam em tabelas inexistentes. GET 405, POST sem segredo 401. Nenhum disparo novo (worker e fila intocados). |
| Logs da Vercel | 283 requisições em 12 h (200, 304 e um 308), nenhuma ≥ 400; produção `barberia-dd2xkmqrc`; sem funções serverless. |
| Logs/estado do Supabase | 4 rotinas sem falha (24 h e 7 dias); fila 0 pendente / 0 falha; 0 sinais antigos; 0 eventos recebidos sem tratamento; nenhuma consulta longa ou trava. A CLI v3 não lê os logs das Edge Functions (só o painel). |
| Segredos da Vercel | 13 variáveis de servidor, nenhuma usada (detalhes abaixo). **Mantidas**, sem ler valores. |
| Push | A Vercel está ligada ao GitHub com produção = `main`; push em outra branch não publica produção. `git.deploymentEnabled` (`2ea5ccc`) impede até a prévia desta branch, então a landing Ordem não foi montada. Sem merge na `main`. |

**Por que as 13 variáveis não são usadas:**
- O site é estático (Vite, que expõe ao código só `VITE_*`). Não há pasta `api/`, funções da Vercel nem integração
  instalada (`vercel integration list` vazio).
- No histórico do Git, os nomes só aparecem num comentário do `.env.example` e na nota do workflow do n8n.
- `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_WEBHOOK_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e
  `WORKER_SECRET` existem também como segredos **do Supabase**, que é de onde as Edge Functions leem. O n8n tem a sua
  própria credencial. As cópias na Vercel não são lidas por ninguém.
- `DATABASE_URL`, `NEXT_AUTH_SECRET`, `NEXTAUTH_URL`, `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID` e
  `S3_SECRET_ACCESS_KEY` não aparecem em nenhum código. As fotos vão ao S3 pela função `media`, com os segredos do
  Supabase.
