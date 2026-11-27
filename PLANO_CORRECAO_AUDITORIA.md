# Plano de correção da auditoria — Barberia AI (Ordem)

Referência: `RELATORIO_AUDITORIA_COMPLETA.md` (2026-11-26). Etapa atual: **1 — desbloquear o sistema** (concluída no código; validação em produção depende das ações humanas abaixo).

Legenda de status: `PENDENTE` · `EM ANDAMENTO` · `CORRIGIDO NO CÓDIGO (não aplicado)` · `VALIDADO` · `BLOQUEADO` · `NÃO IMPLEMENTADO (decisão)`.
Um problema só fica `VALIDADO` com evidência em produção (ou no ambiente isolado), nunca só porque o código mudou.

## Painel da Etapa 1 (estado final em 2026-11-26)

| Item | Corrigido no código | Testado localmente | Aplicado em produção | Validado em produção |
|---|---|---|---|---|
| F01 config do Auth | não precisa de código | — | **sim** (Site URL e Redirect URLs, feito pelo usuário) | **sim**: Google no painel (`/painel/entrar` → `/dashboard`) e na porta do cliente (`/babearia-do-tico/entrar` → `/babearia-do-tico/minhas-reservas`) |
| F01 cadastro e nova senha | — | — | mesma configuração (`/auth/callback**`) | **pendente**: precisa de senha digitada e do link no e-mail (ação humana) |
| F02 migration 0058 | sim | sim (PGlite 6/6; reversão testada) | **sim** (`tem_0058 = true`) | **sim**: reserva real na TICO (teste vencido em 20/11, plano sem cobrança) confirmada e cancelada; `permite_novos = true`; bloqueadas pela regra = 0 |
| F08 migration 0059 + página pública | sim | sim (PGlite + `PublicShop.test.tsx` 2/2) | **sim** (`tem_0059 = true`; front publicado) | **sim**: `/qa-audit-principal` suspensa mostrou "Agendamento indisponível — …não está recebendo reservas pelo site…"; servidor `subscription_allows = false` e `aceita_reservas = false` |
| F10 aviso no painel | sim | sim (`Shell.test.tsx`; localhost com dados reais) | **sim** (front publicado) | **parcial**: em produção a TICO liberada mostra 0 avisos (correto). O aviso com barbearia bloqueada foi visto no localhost com dados reais; em produção não há barbearia bloqueada ativa no painel para exibir (ver F03) |
| Limpeza QA_AUDIT | SQL com trava | sim (3 cenários) | **sim** | **sim**: barbearia, assinatura e endereço = 0; 0 linhas em todas as tabelas com `barbershop_id`; TICO e conta do dono intactas |
| Publicação do front (só Etapa 1, commit `ded7cb8` + correções) | — | tsc ok, 46/46 testes, build ok | **sim**: deploy `barberia-8bpymkoep…` (Ready, Production) | **sim**: o aviso novo aparece em produção. Para reverter: promover `barberia-l32ea4ko3…` |

**Registro da execução (autorizada pelo usuário em 2026-11-26):**
1. Conferência só de leitura no projeto `hbkbdqctelembzqiptpi` (Barberia AI, Postgres 17.11): 0058/0059 ausentes; os 3 planos com `comercial = false`; 1 barbearia bloqueada (TICO); QA_AUDIT com memberships 1, subscriptions 1, barbershop_slugs 1, audit_logs 1 e 0 no resto.
2. `aplicar/0058.sql` e `aplicar/0059.sql`; conferência depois: `tem_0058`/`tem_0059` = true; bloqueadas = 0; o visitante continua sem acesso à função privada e com acesso a `get_public_shop`.
3. Front publicado na Vercel.
4. QA_AUDIT marcada `suspensa` para validar o bloqueio e o aviso, e removida com `aplicar/qa-audit-limpeza.sql`. O único registro de auditoria da criação saiu em cascata, como autorizado.
5. Reserva de teste na TICO (`db525068-3689-4c1e-80b1-c2f6dc952c14`, Maria, número de teste do usuário, 27/11 09:45) confirmada e **cancelada** pela área do cliente.
   - Fila do WhatsApp: `reserva_confirmada` **enviado**; `reserva_criada` cancelado; `reserva_cancelada` pendente (F12).

**Histórico de migrations:** o remoto registra versões por data (ex. `20261116211222`) e não a numeração 00xx. 0058/0059 foram aplicadas por arquivo, como as anteriores; nada de `db push` ou `migration repair`.

**Reversão disponível:**
- Banco: `supabase/aplicar/reverter-0058-0059.sql` (testado).
- Front: `barberia-l32ea4ko3…` na Vercel.

## Critérios de aceitação da Etapa 1

| Critério | Atendido? |
|---|---|
| Login em produção não redireciona para localhost | **Sim**: painel e cliente com Google, validados |
| Regra operacional aprovada para o período sem cobrança | **Sim**: 0058 aprovada e aplicada |
| Reservas permitidas funcionam normalmente | **Sim**: reserva real na TICO confirmada (e cancelada) |
| Reservas proibidas identificadas antes da confirmação | **Sim**: página pública da barbearia suspensa avisa antes; o servidor recusa |
| Caminho seguro para usuários fictícios | **Parcial**: sem Docker (decisão do usuário) não há Supabase local. Usuários fictícios ficam no PGlite (isolado). Na tela, só com contas do usuário (Google) ou contas criadas por ele (senha digitada por ele) |
| Limpeza pendente concluída | **Sim** |
| Nenhuma funcionalidade prejudicada | **Sim**: 1333/1333 testes, tsc, eslint (0 erros) e build; banco conferido depois |
| Testes direcionados e regressão executados | **Sim** |

**Pendências da Etapa 1, de validação, não de código:**
- cadastro e nova senha por e-mail em produção (precisa do usuário);
- aviso do painel exibido em produção com uma barbearia bloqueada.

## Etapa 2 — Sincronização (F05/F06): plano e matriz

**Causas confirmadas (código + produção, 2026-11-26):**
- **F05 (entre sessões):** cache de 5 min (`src/app/providers.tsx:14`), sem `refetchInterval` e **sem nenhum canal Realtime**. A publicação `supabase_realtime` existe no banco, mas está **vazia**, então nenhuma tabela emite eventos. `refetchOnWindowFocus` só busca de novo dados com mais de 5 min.
- **F06 (mesma sessão):** cada ação invalida só a própria tela.
  - `home-bookings`, `customer-bookings`, `analytics`, `analytics-returns`, `analytics-upcoming`, `service-sales` e `inbound` **nunca** são invalidados.
  - A Agenda (`Agenda.tsx:72-76`) invalida só `shop-bookings`/`blocks`/`slots`.
  - O reagendamento não atualiza Início, Clientes nem a fila.
  - O cancelamento do cliente (`useReservations.tsx:30`) não libera `slots`.
  - Mensagens não atualiza a Agenda nem as Comissões.
  - Pagamentos não atualiza Análises, Serviços (vendas) nem o detalhe em Mensagens.
  - As chaves têm formatos diferentes: `home-bookings` = `[k, userId, shopId]`, `booking-payments` = `[k, bookingId]`, `my-bookings` = `[k]`.

**Estratégia (mínima):**
1. **Mesma sessão:** uma lista única das consultas **operacionais** (reservas, dinheiro, mensagens) pelo primeiro nome da chave, e uma função `refreshOperational(queryClient)` usada por todas as ações que mexem nesses dados. Invalidar só refaz o que está na tela; o resto fica marcado como velho e busca ao abrir. Catálogo, site, planos e configurações ficam fora.
2. **Entre sessões:** Supabase Realtime com **um canal por sessão**.
   - **Painel (gestão e barbeiro):** filtro `barbershop_id=eq.<barbearia ativa>`, tabelas `bookings`, `payments`, `expenses`, `financial_ledger`, `outbox_events` e `inbound_webhook_events`. O razão cobre estornos, comissões, repasses e despesas pagas.
   - **Cliente:** filtro `customer_id=eq.<conta>`, só `bookings`.
   - Cada evento chama a mesma `refreshOperational`; rajadas de eventos viram uma só atualização (300 ms).
   - Se o canal cair e voltar, atualiza uma vez para cobrir o que se perdeu.
   - O canal é fechado ao sair da tela, ao trocar de barbearia e ao sair da conta.
   - Sem polling e sem mudar o `staleTime` global.
3. **Banco:** migration `0060` só adiciona essas 6 tabelas à publicação `supabase_realtime`. O **RLS de cada tabela decide quem recebe cada linha** (o mesmo de hoje na API). Sem mudar política nem dado.

**Matriz (antes → depois).** ✅ atualiza na hora; ⏳ até 5 min ou recarregar. "Depois" vale para mesma sessão **e** outra sessão (Realtime).

| Operação (onde nasce) | Dados alterados | Consultas dependentes | Antes (mesma sessão / outra) | Depois |
|---|---|---|---|---|
| Reserva do cliente (`PublicShop`) | bookings, occupancies, outbox_events | shop-bookings, home-bookings, customer-bookings, slots, analytics*, finance-report (previsto), outbox* | slots ✅, my-bookings ✅, resto ⏳ / ⏳ | ✅ / ✅ |
| Cancelar (cliente, Agenda, Mensagens) | bookings, occupancies, outbox_events | idem + my-bookings | parcial / ⏳ | ✅ / ✅ |
| Reagendar (`RescheduleDialog`, Mensagens) | bookings, occupancies, outbox_events | idem | parcial / ⏳ | ✅ / ✅ |
| Concluir / falta (Agenda) | bookings, commissions, financial_ledger | + completed-bookings, commissions, service-sales | só agenda / ⏳ | ✅ / ✅ |
| Reserva manual / bloqueio (Agenda) | bookings/occupancies | shop-bookings, blocks, slots, home-bookings… | parcial / ⏳ | ✅ / ✅ (bloqueio: outra sessão só ao abrir, pois `occupancies` não é monitorada) |
| Registrar / confirmar / descartar / estornar pagamento | payments, refunds, financial_ledger, commissions | payments*, refunds-window, finance-report, commissions, completed-bookings, booking-payments, analytics, service-sales | parcial / ⏳ | ✅ / ✅ |
| Repasse | payouts, commissions, financial_ledger | commissions, payouts, finance-report | ✅ / ⏳ | ✅ / ✅ |
| Regra de comissão | commission_rules | rules, commissions | ✅ / ⏳ | ✅ / ⏳ ao abrir (não monitorada; só a gestão muda) |
| Despesa: criar / pagar / reverter / editar | expenses, expense_events, financial_ledger | expenses*, finance-report | ✅ / ⏳ (F05 provado) | ✅ / ✅ |
| Despesa: excluir | expenses | expenses*, finance-report | ✅ / ⏳ | ✅ / ⏳ ao abrir (eventos de exclusão não passam pelo filtro do Realtime) |
| Resposta do WhatsApp / envio da fila (Edge Functions) | inbound_webhook_events, booking_events, outbox_events | inbound, outbox, outbox-summary | ⏳ / ⏳ | ✅ / ✅ |
| Serviços / profissionais / horários | services, professionals, working_hours | services, professionals, slots (`staleTime 0`), public-shop | ✅ / página pública abre sem cache | sem mudança (já correto) |

## Etapa 2 — Resultado (2026-11-26)

| Item | Corrigido no código | Testado localmente | Validado entre sessões reais | Aplicado em produção | Validado em produção |
|---|---|---|---|---|---|
| F06: mesma sessão (`refreshOperational` em 8 pontos de ação) | sim | sim (`src/lib/sync.test.tsx`: 22 chaves, só operacionais) | — | sim (front publicado) | parcial: telas abertas atualizaram nos testes; não percorri cada tela depois de cada ação |
| F05: canal Realtime (`useRealtimeSync`: painel e cliente) | sim | sim (debounce, reconexão, troca de barbearia, sem canal sobrando) | **sim** (localhost × produção, mesmo banco) | sim (0060 + front + CSP) | **sim** (medido) |
| 0060: publicação com 6 tabelas | sim | sim (PGlite: só as 6, idempotente) | — | sim | sim (`pg_publication_tables` = as 6) |
| CSP `connect-src` + `wss://hbkbdqctelembzqiptpi.supabase.co` | sim (`vercel.json`) | sim (`seguranca.test.ts`: só o projeto, sem curinga) | — | sim | sim (sem violação depois de abrir por endereço novo) |

**Tempos medidos (clique → tela da outra sessão, sem recarregar):**

| Sentido | Ambiente | Tempo |
|---|---|---|
| Cliente reserva → Início do dono | localhost (código novo) × produção | **1,00 s** |
| Cliente cancela → Início do dono | localhost × produção | **1,05 s** |
| Dono cancela na Agenda → "Minhas reservas" do cliente | produção | **0,66 s** |
| Cliente cancela → Início do dono | produção | **0,72 s** |

**Canais e consultas:**
- 1 canal por sessão de painel (`sync:barbershop_id=eq.<barbearia>`) e 1 na área do cliente (`sync:customer_id=eq.<conta>`).
- Navegando Agendamentos → Clientes → Financeiro → Mensagens → Início: sempre 1 canal `joined`.
- Ao sair: 0 canais. Ao entrar de novo: 1.
- Conexão derrubada: o canal fica `errored`, volta sozinho para `joined` e atualiza uma vez.
- Cada mudança gerou várias linhas no banco (reserva + avisos), mas o painel fez **2 consultas** (só as da tela: `bookings` e `finance_report`).
- Sem polling; `staleTime` global de 5 min mantido.

**Achados novos da etapa:**
- **CSP sem `wss`:** em produção o navegador bloqueava o WebSocket do Realtime (`connect-src`). Corrigido no `vercel.json` (só o host do projeto).
- **Cache do navegador:** quem abriu o site entre os dois deploys de hoje pode manter o CSP antigo até o próximo deploy que mude o `index.html` (o servidor responde 304 e o Chrome guarda os cabeçalhos antigos). Abrir de novo por outro endereço ou o próximo deploy resolve. Risco baixo, janela de 6 min.

**Testes bloqueados ou parciais (roteiro para o ambiente isolado):**
- Movimentação financeira entre sessões (pagamento, estorno, repasse, despesa): **BLOQUEADO**. Sem ambiente isolado e sem dado financeiro fictício em barbearia real. A publicação das tabelas e o mesmo canal estão provados; falta medir.
- Resposta do WhatsApp e mudança da fila refletidas em Mensagens: **PARCIAL**. `outbox_events` e `inbound_webhook_events` estão publicados e no canal; não medi uma resposta SIM/NÃO ao vivo.
- Celular e computador ao mesmo tempo: não testado (mesmo mecanismo do teste entre abas).
- Lara: fora (F07).

**Roteiro (repetir no ambiente isolado ou com autorização):**
1. Abrir o painel em uma sessão e Financeiro em outra.
2. Registrar e confirmar um pagamento fictício; medir *Receita* na outra sessão.
3. Estornar; repassar; criar, pagar, reverter e excluir uma despesa. A exclusão em outra sessão só aparece ao abrir a tela; está documentado.
4. Responder SIM a um lembrete; medir *Respostas recebidas*.

**Publicação e reversão:**
- Publicado em `barberia-icg5h6979…` = base da Etapa 1 (`ded7cb8` + Etapa 1) + Etapa 2 + CSP. Nenhuma outra mudança local foi junto.
- Para reverter o front: promover `barberia-8bpymkoep…` (só Etapa 1).
- Para reverter o banco: `supabase/aplicar/reverter-0060.sql`. Sem a publicação, o canal só deixa de receber eventos; a mesma sessão continua atualizando.

**Dados de teste:** 3 reservas de teste na TICO (Maria, número de teste do usuário, 27/11 às 10:30, 11:30 e 12:30), todas **canceladas**. As confirmações saíram para o WhatsApp do usuário; os avisos de cancelamento ficaram pendentes na fila (F12). Nenhum dado financeiro criado.

**Critérios de aceitação da Etapa 2:**

| Critério | Atendido? |
|---|---|
| Nenhuma rota fica com dado antigo depois de uma ação na mesma sessão | Sim no código e nos testes automatizados; na tela, validado nas telas que estavam abertas durante os testes |
| Reservas e cancelamentos de outra sessão aparecem sozinhos | **Sim** (0,66–1,05 s) |
| Meta de até 5 s | **Sim** |
| Consultas financeiras atualizadas depois das ações | Mesma sessão: sim. Entre sessões: **bloqueado** (sem ambiente isolado) |
| Alterações externas (Edge Functions/WhatsApp) refletidas | **Parcial** (tabelas e canal prontos; sem medição ao vivo) |
| Nenhum usuário recebe dado de outra barbearia | Sim (filtro + RLS do Realtime = RLS da API; cliente só com `customer_id` próprio) |
| Sem canal duplicado nem abandonado | **Sim** (medido) |
| Sem aumento desnecessário de consultas | **Sim** (2 consultas por mudança; sem polling) |
| Recupera depois de reconectar | **Sim** (medido) |
| Funcionalidades existentes preservadas | Sim (1343/1343, tsc, build, eslint sem erros) |
| Sem recarregar a página | **Sim** |

## Etapa 3 — Financeiro, comissões e repasses (F04, F09, F13): plano

1. **F04:** conferir no banco (só leitura) o lançamento de R$ 100 e achar a causa. Teste vermelho em PGlite. Corrigir com uma fonte só para "Recebido" e provar que dados sãos não mudam.
2. **F09:** levantar as regras do banco (modalidades, escopo, prioridade, congelamento, estorno, repasse) e propor a regra para aprovação. **Sem implementar.**
3. **F13:** conferir todo cálculo de dinheiro no front e no banco (centavos inteiros, arredondamento só em `freeze_commission`). Corrigir só se houver erro.
4. **Cenários:** rodar os cenários financeiros em PGlite (todas as migrations de produção + a correção), mais `financeiro.test.ts` e `estorno-repasse.test.ts`.
5. **Entrega:** atualizar este plano, regressão completa e preparar a migration para publicação. **Não aplicar sem autorização.**

## Etapa 3 — Resultado (2026-11-26)

| Item | Corrigido no código | Testado localmente | Aplicado em produção | Validado em produção |
|---|---|---|---|---|
| F04: `finance_report` soma "Recebido" das mesmas tabelas das telas (0061) | sim | sim (vermelho → verde; suítes financeiras sem mudança) | **sim** (2026-11-27, com autorização) | **sim**: Financeiro e Início da TICO mostram Recebido R$ 0,00 = gráfico e origem; Resultado −R$ 1.500,00 |
| F09: opção A (prevista × disponível), 0062 + front | **sim** (2026-11-27, aprovada pelo usuário) | sim (`comissao-disponivel.test.ts` 14/14; vermelho → verde) | **sim** (0062 + front `barberia-7zliaiz0k`, 2026-11-27) | **sim** (estrutura, funções, permissões e telas da gestão; sem movimentação real: 0 comissões) |
| F13: arredondamento | nada a corrigir | sim (QA-DB-08; front só soma centavos inteiros) | — | — |
| F20 (novo): totais de Comissões, Repasses e Meus ganhos vêm de lista cortada | **sim** (`commission_totals` no banco) | sim (210 comissões; barbeiro só o próprio) | **sim** (mesma publicação) | **sim** (dono: TICO e outra barbearia; visitante recusado). Meus ganhos (barbeiro): BLOQUEADO na tela |

**F04: causa confirmada no banco (só leitura).**
- O razão da TICO tem 1 lançamento `pagamento` de R$ 100 (07/11, 00:28 UTC). O pagamento (`ref_id`) e a reserva (`f8e6c17c…`) **não existem mais**.
- É o único lançamento de pagamento do banco inteiro. Não há pagamento confirmado sem lançamento.
- Nenhuma função do sistema apaga reserva ou pagamento confirmado, e o razão bloqueia `update/delete` (`financial_ledger_immutable`). Então os dois foram removidos direto no banco; quem e quando não ficou registrado (`audit_logs` só tem os avisos da reserva até 16/11).
- O card "Receita (recebido)" e o Início liam o razão; gráfico, origem, movimentações e Análises leem `payments`/`refunds`.

**Correção (0061, mínima):**
- Só o `select` de `v_rec` muda: pagamentos confirmados pela data da confirmação − estornos pela data do estorno, no fuso da barbearia (a regra de `confirmedIn`/`refundsIn` e de `confirmedRevenue`).
- Assinatura, colunas, permissões e as outras contas (previsto, custos, comissões, resultado, a pagar) iguais.
- O razão não é alterado. O lançamento órfão continua lá, para auditoria.
- Em dados sãos o número é o mesmo: confirmar e estornar gravam o razão na mesma transação, com o mesmo `now()`.

**Fonte de cada indicador (depois da 0061):**

| Indicador | Onde aparece | Fonte | Data |
|---|---|---|---|
| Recebido (receita) | Resumo (card, gráfico, origem, movimentações), Início, Análises, Lara | `payments` confirmados − `refunds` | confirmação / estorno |
| A confirmar | Resumo, Pagamentos | `payments` sem `confirmado_em` | registro |
| Previsto (faturamento agendado) | Resumo | `bookings` pendente/confirmado/concluído × preço da reserva | início da reserva |
| Custos | Resumo, Despesas | `expenses` paga (valor pago, `pago_em`) + legado (`data`) | pagamento |
| Despesas a pagar | Resumo, Despesas | `expenses` pendente | vencimento |
| Comissões a repassar / já repassadas | Resumo (do mês) | `commissions` por status | criação da comissão (conclusão) |
| A repassar / Já repassado | Repasses, Comissões, Meus ganhos | `commissions` (lista, ver F20) | todas as datas |
| Resultado estimado | Resumo | recebido − custos − comissões (provisionadas + liquidadas) do mês | — |

**F13:** consistente. Arredondamento só em `freeze_commission`: meio centavo para cima, por atendimento (40% de R$ 33,33 = R$ 13,33). Fixo limitado ao preço. O front só soma centavos inteiros. `parseMoney`/`parsePercent` não usam ponto flutuante. `Math.round` aparece só em médias e percentuais exibidos (ticket médio, % do gráfico). Nada alterado.

**F20 (novo, P2, latente):** `fetchCommissions` traz as 200 comissões mais recentes e `fetchPayouts`, os 100 repasses mais recentes. "A repassar", "Já repassado" e "Meus ganhos" somam essa lista, mas `create_payout` liquida **todas** as provisionadas. Com mais de 200 comissões numa barbearia, a tela mostra menos do que o repasse paga. Hoje não acontece: produção tem 0 comissões. Correção proposta: total a repassar pelas provisionadas (sem corte) e já repassado pela soma de `payouts`, junto com a F09.

**F09: regras atuais (banco).**
- Modalidades: percentual (pontos-base, 0–100% com 2 casas) e fixo (centavos, limitado ao preço da reserva).
- Escopo e prioridade: profissional + serviço > profissional > serviço > geral da barbearia (uma regra por escopo).
- Quando nasce: ao **concluir** (`set_booking_status` → `freeze_commission`). Base = preço gravado na reserva, regra copiada (mudar preço ou regra depois não altera a comissão). Falta e cancelamento não geram comissão.
- Pagamento: não influencia. Concluído sem pagamento gera comissão e entra no repasse (QA-DB-04/10).
- Pagamento parcial: vários pagamentos até o preço; acima, `overpayment`. A comissão continua sobre o preço inteiro.
- Desconto: **não existe** no sistema (nem campo nem regra). O preço da reserva é o preço do serviço na hora da reserva.
- Estorno: parcial mantém a comissão inteira; total (líquido 0) cancela a provisionada; depois do repasse é recusado (`commission_settled`).
- Repasse: liquida todas as provisionadas do profissional, de qualquer data; a mesma chave não duplica; sem pendência, `nothing_to_pay`.

**F09: regra recomendada (aprovada pelo usuário em 2026-11-27 como opção A e implementada; ver "Etapa 3 — Finalização").**
1. **Comissão prevista:** como hoje (na conclusão, sobre o preço da reserva, regra congelada). O barbeiro vê como "Prevista".
2. **Disponível para repasse:** a regra aplicada ao recebido líquido confirmado do atendimento, limitada à prevista.
   - Percentual: % × recebido.
   - Fixo: fixo × recebido ÷ preço (meio centavo para cima), ou seja, fixo inteiro quando quitado.
   - Não pago: disponível 0.
3. **Pagamento parcial:** libera a parte proporcional; o restante fica "aguardando pagamento" e entra no repasse seguinte quando o cliente pagar.
4. **Estorno antes do repasse:** reduz o disponível na mesma proporção (total zera e cancela, como hoje). **Depois do repasse:** continua recusado.
5. **Desconto:** como não existe, um valor menor recebido é tratado como pagamento parcial. Desconto formal seria funcionalidade nova.
6. **Histórico:** comissões já repassadas não mudam. A regra vale para as provisionadas a partir da publicação.
- Implementação estimada (só depois do "sim"): uma migration (valor liquidado por comissão e `create_payout`/`refund_payment` pelo disponível) + rótulos em Comissões, Repasses e Meus ganhos + F20. Média; precisa de autorização de publicação.
- Alternativas: (B) liberar só quando quitado (mais simples, mas o pagamento parcial trava a comissão para sempre); (C) manter como hoje (a barbearia assume o risco).

**Cenários (PGlite, migrations de produção + 0061; `evidencias/auditoria-completa/vitest-etapa3-cenarios.txt`):**

| Cenário | Esperado | Encontrado | Status |
|---|---|---|---|
| Pago integralmente (40% × 3 × R$ 50) | comissão R$ 60; recebido R$ 150 | 3 × 2000; 15000 | APROVADO (QA-DB-01) |
| Não pago | regra atual: comissão R$ 20 e entra no repasse | 2000; repasse 16666 inclui | APROVADO (regra atual; F09) |
| Pagamento parcial (R$ 30 + R$ 20) | recebido R$ 50; relatório = telas | 8500 no total do cenário = telas | APROVADO (`financeiro-fonte-unica`) |
| Percentual e fixo | 40%; fixo R$ 15; fixo > preço limitado | 2000; 1500; 3333 | APROVADO (QA-DB-01, 09) |
| Desconto | não suportado | — | NÃO SE APLICA |
| Cancelamento | sem comissão; sem pagamento | igual; `booking_not_payable` | APROVADO (QA-DB-05) |
| Estorno parcial e total | parcial mantém; total cancela; depois do repasse recusa | `provisionada`; `cancelada`; `commission_settled` | APROVADO (QA-DB-11) |
| Estorno parcial no Recebido | R$ 50 − R$ 15 | 3500 | APROVADO (`financeiro-fonte-unica`) |
| Repasse | liquida as provisionadas | igual | APROVADO (QA-DB-10) |
| Pagamento/repasse duplicado | mesma chave = mesmo registro; excedente recusado; 2º repasse sem pendência recusado | igual | APROVADO (QA-DB-03, 10) |
| Preço do serviço muda depois | base mantida (R$ 50) | 5000 | APROVADO (QA-DB-06) |
| Regra muda depois | comissão mantida | 2000 | APROVADO (QA-DB-07) |
| Permissões | barbeiro só as próprias comissões; não paga, não repassa, não lê relatório; outra barbearia não vê nada | igual | APROVADO (QA-DB-15–17, `financeiro.test.ts` F07-06) |
| Pagamento apagado fora do sistema | não vira receita; razão intacto | antes 13500 ≠ 8500 (vermelho); com 0061 8500 = telas | APROVADO |
| Sincronização entre telas (mesma sessão) | toda ação financeira atualiza as chaves financeiras | `refreshOperational` (Etapa 2) | APROVADO (`sync.test.tsx`) |
| Sincronização financeira entre sessões | — | — | **BLOQUEADO** (sem ambiente isolado; não crio dado financeiro na TICO) |
| Conferência na interface com dados financeiros | — | — | **BLOQUEADO** (mesmo motivo; produção não tem comissão nem pagamento confirmado) |

**Publicação e reversão da 0061 (APLICADA em 2026-11-27, com autorização):**
- Aplicada: `supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0061.sql`. Não precisou de deploy do front.
- Conferido só leitura: a função soma `payments`, não lê mais o razão, uma versão só, `authenticated` executa e `anon` não; o razão continua com 4 linhas (o órfão de R$ 100 preservado).
- Conferido na tela (produção, TICO, novembro): Financeiro › Resumo com Receita R$ 0,00 = gráfico e origem; Resultado −R$ 1.500,00; Início com "Recebido (mês)" R$ 0,00.
- Conferir (só leitura): o recebido de novembro da TICO = R$ 0,00; Resultado estimado = −R$ 1.500,00 (antes −R$ 1.400,00).
- Reverter: `supabase/aplicar/reverter-0061.sql` (volta a versão da 0029).

**Correção da regressão da Etapa 2 (ambiente de testes):** a regressão da Etapa 2 informou 1343/1343, mas o `vitest` terminava com código 1. Havia 6 erros não tratados (`"event" argument must be an instance of Event`) em `Shell.test`, `Home.test`, `Messages.test`, `booking-pages` e `catalog-pages`. Causa: o `Shell` abre o canal Realtime, e nos testes o cliente usava o `.env` e abria um WebSocket de verdade com o Supabase de produção. Correção: `src/tests/setup.ts` troca o WebSocket por um que nunca conecta (só nos testes; produção não muda).

**Regressão final da Etapa 3:** `vitest` 110 arquivos / **1346** testes, código 0, sem erros não tratados (`evidencias/auditoria-completa/vitest-etapa3.txt`); `tsc -b` 0; `eslint` 0 erros (26 avisos antigos); `build` ok.

**Arquivos da Etapa 3:** `supabase/migrations/0061_recebido_fonte_unica.sql`, `supabase/aplicar/0061.sql`, `supabase/aplicar/reverter-0061.sql`, `supabase/tests/financeiro-fonte-unica.test.ts` (novo), `supabase/tests/migracoes.test.ts`, `src/tests/setup.ts`, `CLAUDE.md`, este plano.

## Etapa 3 — Finalização: F09 (opção A) e F20 (2026-11-27)

**Regra implementada (opção A, aprovada):**
- **Prevista:** igual a antes. Nasce ao concluir, sobre o preço da reserva, com a regra congelada e meio centavo para cima.
- **Disponível** = comissão × (pago e confirmado − estornos, limitado ao preço) ÷ preço, meio centavo para cima.
  - Calculada sempre do total (`private.commission_available`), nunca somando parcelas arredondadas.
  - Quitado = comissão inteira; sem pagamento = 0; a confirmar não conta. Vale para percentual e fixo.
- **Repasse** (`create_payout`): paga a cada comissão "disponível − já repassado" (`commissions.repassado_centavos`).
  - A comissão só vira `liquidada` quando o repassado chega a ela; repasse parcial fica `provisionada`, com o valor repassado gravado.
  - Mesma chave = mesmo repasse. Sem nada liberado: `nothing_to_pay`.
  - Um check impede repassado acima da comissão.
- **Estorno** (`refund_payment`): antes do repasse, reduz o disponível. O que deixaria o disponível abaixo do já repassado é recusado (`commission_settled`, nada gravado). Estorno total sem repasse cancela a comissão, como antes.
- **Já repassadas:** preservadas (repassado = comissão). Nenhum valor, repasse ou lançamento antigo muda. Produção tem 0 comissões e 0 repasses (conferido só leitura).
- **Resumo** (`finance_report`): "Comissões não repassadas" = comissão − repassado; "já repassadas" = repassado (inclui o parcial). A soma é igual à de antes, então o Resultado não muda.
- **F20** (`commission_totals(barbearia)`): liberado, aguardando pagamento, repassado e nº de repasses por profissional, somando todos os registros.
  - Gestão vê todos; barbeiro, só o próprio card; outra barbearia não vê nada; visitante não executa.
  - Repasses, Comissões e Meus ganhos leem só isso. A lista de comissões continua com as 200 mais recentes, avisando que os totais somam todas.

**Concorrência (sem perda nem duplicação):**
- `create_payout` trava as comissões antes de calcular e calcula as partes uma vez só.
- Um pagamento confirmado no meio do repasse fica para o repasse seguinte.
- Um estorno no meio do repasse faz o repasse ser recusado (`payout_conflict`), sem gravar nada.
- Um repasse no meio do estorno paga só o que sobrou depois do estorno.
- `refund_payment` também trava a comissão, e o estorno espera o repasse terminar.

**Testes (PGlite, migrations de produção + 0062; `evidencias/auditoria-completa/vitest-etapa3-f09-f20.txt`):**

| Cenário | Esperado | Encontrado | Status |
|---|---|---|---|
| Já repassada pela regra antiga | comissão, repasse e status iguais | 2000 / 2000 / liquidada | APROVADO |
| Concluído sem pagamento | prevista R$ 20; disponível 0; repasse recusado | igual; `nothing_to_pay` | APROVADO |
| A confirmar | não libera | `nothing_to_pay` | APROVADO |
| Parcial (R$ 25 de R$ 50) e quitação | repassa 1000, depois 1000; liquidada | igual | APROVADO |
| Arredondamento: 3 × R$ 11,11 de R$ 33,33 (40%) | 444 + 445 + 444 = 1333, sem sobra | igual | APROVADO |
| Fixa R$ 15: paga R$ 20, depois R$ 30 | 600, depois 900 | igual | APROVADO |
| Estorno de R$ 15 antes do repasse | disponível 40% de R$ 35 = 1400 | 1400 | APROVADO |
| Estorno depois do repasse (abaixo do repassado) | recusado, nada gravado | `commission_settled`; estornos iguais | APROVADO |
| Estorno total antes do repasse | comissão cancelada | `cancelada`; `nothing_to_pay` | APROVADO |
| Repasse duplicado (5 chamadas, mesma chave) | um repasse; nada a mais | 1 id; 2000; `nothing_to_pay` | APROVADO |
| Repassado acima da comissão | nunca | 0 linhas | APROVADO |
| Razão × repasses | iguais | iguais | APROVADO |
| Estorno no meio do repasse | repasse recusado, nada gravado | `payout_conflict`; contagens iguais | APROVADO |
| Repasse no meio do estorno | repasse paga só o que sobrou | repassado 1000 (de 2000) | APROVADO |
| Confirmação no meio do repasse | entra no próximo, nunca em dobro | 1000 + 1000 = 2000 | APROVADO |
| 210 comissões (150 pagas) | totais e repasse somam todas | 150 000 liberados; 60 000 aguardando; repasse 150 000 | APROVADO |
| Permissões dos totais | barbeiro só o próprio; outra barbearia nada; visitante não executa | igual | APROVADO |
| Resumo × comissões | não repassadas + já repassadas = comissões | igual | APROVADO |
| Reversão com repasse parcial | recusada (`reversao_bloqueada`) | igual | APROVADO |
| Reversão sem repasse parcial | volta as funções antigas, sem a coluna nem as funções novas | igual (teste temporário) | APROVADO |
| Telas (Repasses, Comissões, Meus ganhos, Resumo) | totais do banco; botão com o liberado; barbeiro sem `fetchPayouts` | `Finance.test.tsx` | APROVADO |
| Na interface com dados reais | — | — | **BLOQUEADO** (não crio dado financeiro em produção; sem ambiente isolado) |

**Regressão final:** `vitest` 111 arquivos / **1361** testes, código 0, sem erros não tratados (`evidencias/auditoria-completa/vitest-etapa3-final.txt`); `tsc -b` 0; `eslint` 0 erros (26 avisos antigos); `build` ok.

**Arquivos (F09/F20):**
- Banco: `supabase/migrations/0062_comissao_disponivel.sql`, `supabase/aplicar/0062.sql`, `supabase/aplicar/reverter-0062.sql`.
- Testes: `supabase/tests/comissao-disponivel.test.ts` (novo), `supabase/tests/migracoes.test.ts`, `src/features/finance/pages/Finance.test.tsx`, `src/features/finance/domain.test.ts`, `src/lib/sync.test.tsx`.
- Front: `src/features/finance/api.ts` (`fetchCommissionTotals`), `summary.ts` (sai `commissionsByProfessional`), `components/PayoutsTab.tsx`, `components/CommissionsTab.tsx`, `components/SummaryTab.tsx` (rótulo), `pages/Finance.tsx` (Meus ganhos), `domain.ts` ("Prevista"), `src/lib/sync.ts` (`commission-totals`).

**Publicação (EXECUTADA em 2026-11-27, com autorização do usuário):**

*Antes de aplicar (só leitura):*
- 0 comissões e 0 repasses em produção.
- A coluna `repassado_centavos` e as funções novas não existiam.
- O corpo de `create_payout`, `refund_payment` (0042) e `finance_report` (0061) no remoto era **idêntico** ao do repositório (md5 do `prosrc`), então a 0062 substituiu exatamente o que estava no ar.
- Assinaturas iguais; `private.has_role` e `private.is_my_professional` presentes.
- Histórico: como nas anteriores (0058–0061), aplicação por arquivo; o `schema_migrations` remoto não lista 0004+ e não foi mexido. O teste de deriva `aplicar/0062.sql` = migration passou antes da aplicação.

*Aplicação:* `supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0062.sql`.

*Depois (só leitura):*
- A coluna e o check `commissions_repassado_limite` existem; 0 comissões divergentes.
- `commission_totals` executável por `authenticated` e não por `anon`; `private.commission_available` não é executável pela API.
- `create_payout`, `refund_payment` e `finance_report` nas versões novas, uma versão cada; o `finance_report` mantém o Recebido da 0061.
- O razão continua com 4 linhas.

*Front:*
- Publicado em seguida, da cópia limpa da publicação anterior (Etapa 1 + Etapa 2 + CSP) com **só** os 8 arquivos da F09/F20 (mais os testes deles e `src/tests/setup.ts`).
- Cada diff foi conferido antes de copiar: só Etapa 3.
- Na cópia: sem `.env`, `node_modules` e `dist`; `tsc` 0; 69 testes; build ok.
- Deploy `barberia-7zliaiz0k` (Production, Ready). Antes: `barberia-icg5h6979`.

*Validação em produção (TICO, conta do dono, sem nenhuma movimentação criada):*
- **Comissões:** "Comissões calculadas / Liberadas (a repassar) / Aguardando pagamento / Já repassadas" R$ 0,00; filtro Todas/Previstas/Repassadas; regra 40% listada.
- **Repasses:** "A repassar / Aguardando pagamento / Já repassado" R$ 0,00 e "Repasses feitos" 0; texto da liberação proporcional; "Nada a repassar".
- **Resumo:** Receita R$ 0,00; Resultado −R$ 1.500,00; "Comissões não repassadas" R$ 0,00 · "Já repassadas: R$ 0,00" (o rótulo antigo sumiu).
- **Permissões e isolamento** (chamadas só de leitura pela sessão do dono):

| Chamada | Resultado |
|---|---|
| `commission_totals` da TICO | 200 `[]` |
| `commission_totals` de outra barbearia | 200 `[]` (nada vaza) |
| Visitante sem login | 401 `permission denied` |
| `finance_report` de outra barbearia | 403 `forbidden` |
| `commission_available` | 404 (não exposta) |

- **Meus ganhos (barbeiro): BLOQUEADO na tela** (não há sessão de barbeiro; o agente não digita senha). Coberto por `Finance.test.tsx` e por `comissao-disponivel.test.ts` (barbeiro só vê o próprio card).

**Reversão (preparada):**
- Front: promover `barberia-icg5h6979`. Funciona com a 0062: o repasse segue a regra nova, e a tela volta a mostrar a prevista como "A repassar".
- Banco: depois do front, `supabase/aplicar/reverter-0062.sql`.
- **Trava preservada:** a reversão é recusada (`reversao_bloqueada`) se houver repasse parcial em comissão aberta, porque a regra antiga pagaria a comissão inteira de novo; nesse caso, decidir antes.

**Pendência nova (obrigatória antes da 0057):** a `0057` (preparada, não aplicada) soma "comissões a receber" com `status = 'provisionada' and payout_id is null` (`get_leave_summary`). Com a 0062 no ar, um repasse parcial grava `payout_id` e deixa a comissão `provisionada`, então essa soma esconderia o restante. **Antes de aplicar a 0057: trocar por `sum(valor_centavos - repassado_centavos)` das `provisionada`** e incluir um teste com repasse parcial.

**Pendências da Etapa 3:** Meus ganhos (barbeiro) na tela, em produção; repasse com movimentação real (primeiro atendimento pago e repassado de verdade, acompanhado pelo dono).

**Pendências mantidas (sem evidência nova; não resolvidas):** cadastro e recuperação por e-mail; ambiente isolado; sincronização financeira entre sessões; respostas do WhatsApp ao vivo; exclusão de despesa entre sessões (o Realtime não entrega exclusão filtrada); regra de comissão e bloqueio de horário entre sessões (tabelas fora do Realtime); reserva nova em produção depois da correção do CSP (só cancelamentos foram medidos).

## Etapa 4 — Demais correções (F03, F07, F11, F12, 0057, F14–F19): plano (2026-11-27)

1. **F03:**
   - ordem fixa das barbearias (data de criação);
   - a escolhida fica guardada por conta (`localStorage`, só nesta aba até trocar) e um seletor no cabeçalho aparece quando há mais de uma unidade da equipe;
   - o Início usa a mesma escolha;
   - cache e Realtime já são por id da barbearia (conferido: todas as chaves de gestão levam o id; o canal troca com a unidade).
2. **F07:**
   - classificar o erro do provedor pela resposta (401 chave inválida, 403 sem permissão, 404 modelo indisponível, 429 sem crédito ou limite);
   - conferir a chave com a mesma chamada da Lara (endpoint e modelo);
   - o card mostra o estado real (teste vivo ao abrir), sem expor a chave;
   - as funções `assistant` e `ai-credentials` só entram no ar com autorização.
3. **F11/F12:**
   - F11 é dado, não código: 57 mensagens apagadas pela gestão (`delete_outbox_event`, registradas como `outbox.deleted`);
   - F12 é funcionalidade não implementada: cancelamento, criação, reagendamento e conclusão entram na fila, mas a fila só envia confirmação, lembretes, retorno e o link de reagendar;
   - corrigir a tela, que mostra "Na fila" para o que nunca sai;
   - nenhum envio novo; nada antigo é disparado.
4. **0057:** `get_leave_summary` soma "comissão − já repassado" das provisionadas (repasse parcial da 0062). Teste com repasse parcial. Não aplicar.
5. **Interface:**
   - F14: o aviso some ao editar o campo;
   - F15: espaço no fim da tela para o botão da Lara;
   - F16: reavaliar com teste antes de mexer;
   - F17: listar o que é só local (a landing não vai junto);
   - F18: número do WhatsApp com o 9 na exibição, sem mudar o número salvo;
   - F19: máscara no cadastro.
6. **Revisão F01–F20,** regressão completa e o plano atualizado. **Nada publicado sem autorização.**

## Etapa 4 — Resultado (2026-11-27)

| Item | Causa confirmada | Correção | Testes (vermelho → verde) | Publicado |
|---|---|---|---|---|
| **F03** várias barbearias | `staff[0]` sem ordem no `select` | ordem por criação; escolha por conta (`selectBarbershop`, memória da aba + `localStorage`); seletor "Barbearia ativa" no cabeçalho quando há mais de uma da equipe; o Início usa a mesma escolha | `useActiveBarbershop.test.tsx` 3; `home/api.test.ts` 1; `Shell.test.tsx` 2 | não |
| **F07** Lara | ao salvar, a chave só listava modelos (`/v1/models`); no uso, a Lara chama `/v1/responses` com o modelo, e 401 e 403 viravam o mesmo "recusada". Causa exata da TICO: só depois de publicar (o card mostrará) | `providerCode` (401 inválida, 403 sem permissão, 404 modelo, 429 sem crédito/limite); `probeKey` = mesma chamada e mesmo modelo, ao salvar e ao abrir o card (`verificar: true`); card e chat com o estado real | `assistant.test.ts` 4; `AiKeyCard.test.tsx` 2 | não (funções + front) |
| **F11** lista vazia × 9 respostas | 57 mensagens apagadas pela gestão (06–18/11), pelo próprio painel | nenhuma (dado, não código) | — | — |
| **F12** avisos que não saem | a fila só envia confirmação, lembretes, retorno e link de reagendar | apresentação: "Não sai pelo WhatsApp" na lista, nos filtros e no resumo (0063, só leitura). Nada novo é enviado | `fila-registro.test.ts` 2; `messaging/domain.test.ts` 2; `Messages.test.tsx` | não |
| **0057** | a soma de "a receber" ignorava o repasse parcial | `sum(valor − repassado)` das provisionadas; depende da 0062 (anotado no `aplicar/0057.sql`) | `sair-excluir-conta.test.ts` (repasse parcial de R$ 10 em R$ 24 → R$ 14) | não (não aplicar sem autorização) |
| **F14** | o aviso só era recalculado ao salvar | editar o campo apaga o aviso dele | `catalog-pages.test.tsx` 1 | não |
| **F15** | o fim do conteúdo ficava sob o botão (pb 5rem; o botão ocupa 5–8,5rem) | com a Lara: pb 9rem no celular e 6rem no desktop | `Shell.test.tsx` 2 | não |
| **F16** | falso positivo | nenhuma | `PublicShop.test.tsx` 1 (passa sem mudança) | — |
| **F17** | por decisão | nenhuma (lista abaixo) | — | — |
| **F18** | o WhatsApp informa contas antigas sem o 9 | `formatWhatsAppNumber` só na exibição (celular de 8 dígitos ganha o 9; fixo e estrangeiro iguais) | `br.test.ts` 2; `WhatsAppConnect.test.tsx` | não |
| **F19** | `AuthInput` usava `<Input type="tel">` | o campo usa o `PhoneInput` do site | `auth-flow.test.tsx` (T1) | não |

**Cache, Realtime e permissões na troca de unidade (F03):**
- Todas as chaves de gestão levam o id da barbearia, incluindo `lara-chat`, `whatsapp-status`, `plan-usage`, `commission-totals` e `finance-report`. Então a troca não mostra dado da outra unidade.
- O canal Realtime é por barbearia: trocar fecha o anterior (`sync.test.tsx`).
- O papel é o da unidade escolhida: gestão numa, barbeiro na outra (`useActiveBarbershop.test.tsx`). O RLS continua decidindo no banco.

**F17 — o que existe só no local (não publicar com as correções):**
- marca e landing "Ordem": `index.html`, `src/index.css`, `public/images/landing/`, `public/images/marca/`, `public/images/CREDITOS.md`, `src/ui/brand.tsx`, `src/features/landing/*`, `ClientHeader.tsx`, `PublicHeader.tsx`, `AuthDialog.tsx`, `DeleteAccountDialog.tsx`, `BarbershopList.tsx`, `HomeView.tsx`, `useShopLogo.ts`, `site/templates/shared.tsx`, `PublicShop.tsx` (logo);
- removidos só no local: `ShopLogo.tsx`, `landing/components/demos.tsx`.
- **`Shell.tsx` e `Home.tsx` misturam a marca e a Etapa 4:** na publicação, levar só os trechos da Etapa 4.

**Regressão:** `vitest` 113 arquivos / **1384** testes, código 0, sem erros não tratados (`evidencias/auditoria-completa/vitest-etapa4.txt`); `tsc -b` 0; `eslint` 0 erros (26 avisos antigos); `build` ok.

**Arquivos da Etapa 4:**
- **Banco:** `supabase/migrations/0063_fila_registro.sql`, `supabase/aplicar/0063.sql`, `supabase/aplicar/reverter-0063.sql`; `0057_saida_exclusao_equipe.sql` e `aplicar/0057.sql` (soma de "a receber").
- **Funções:** `supabase/functions/_shared/assistant.ts` (`providerCode`, `probeKey`, `ANTHROPIC_MODEL`), `assistant/index.ts`, `ai-credentials/index.ts`.
- **Front:** `catalog/hooks/useActiveBarbershop.ts`, `home/api.ts`, `home/pages/Home.tsx`, `app/Shell.tsx`, `catalog/components/ServiceDialog.tsx`, `auth/components/AuthForms.tsx`, `lib/br.ts`, `settings/components/WhatsAppConnect.tsx`, `settings/ai-api.ts`, `settings/components/AiKeyCard.tsx`, `settings/components/AssistantChat.tsx`, `messaging/domain.ts`, `messaging/components/CentralParts.tsx`, `messaging/pages/Messages.tsx`, `messaging/components/MessageBookingDialog.tsx`.
- **Testes:** `useActiveBarbershop.test.tsx` (novo), `fila-registro.test.ts` (novo), `home/api.test.ts`, `Shell.test.tsx`, `assistant.test.ts`, `AiKeyCard.test.tsx`, `AssistantChat.test.tsx`, `messaging/domain.test.ts`, `Messages.test.tsx`, `sair-excluir-conta.test.ts`, `catalog-pages.test.tsx`, `PublicShop.test.tsx`, `br.test.ts`, `WhatsAppConnect.test.tsx`, `auth-flow.test.tsx`, `migracoes.test.ts`.

**Publicação (aguarda autorização; nada executado). Qualquer ordem funciona; recomendada:**
1. `supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0063.sql`. Só leitura; com o front antigo, o pendente que não sai só deixa de contar em "Na fila".
2. `supabase functions deploy assistant ai-credentials --use-api`, com o JWT mantido. O `ai-credentials` agora importa `_shared/assistant.ts`. Com o front antigo, nada muda, porque o estado só vem com `verificar`.
3. Front pela cópia limpa (`barberia-7zliaiz0k`), com só os arquivos acima.
   - `Shell.tsx` e `Home.tsx`: só os trechos da F03/F15, sem a marca "Ordem".
   - Na cópia: `tsc`, testes e build.
4. Conferir: o seletor só aparece com mais de uma barbearia (a TICO tem uma); o card da Lara mostra o estado real e a causa; Mensagens mostra "Não sai pelo WhatsApp" nos cancelamentos de teste.

**Reversão:**
- Front: promover `barberia-7zliaiz0k`.
- Funções: publicar as versões do commit (`git show HEAD:supabase/functions/<nome>/index.ts` e `_shared/assistant.ts`).
- Banco: `supabase/aplicar/reverter-0063.sql`.

## Etapa 4 — Publicação (2026-11-27, com autorização do usuário)

**Ajustes antes de publicar (pedidos na autorização):**
- **Custo da Lara:** a primeira versão testava a chave toda vez que o chat abria e de novo ao voltar à aba depois de 5 minutos. Cada teste é uma chamada paga.
  - Agora só o card de Configurações testa a chave, no máximo a cada 30 min e sem repetir ao voltar à aba (`AiKeyCard`: `staleTime` 30 min, `refetchOnWindowFocus: false`).
  - O chat só lê o que está salvo, sem chamar o provedor.
  - Ao salvar, o servidor devolve `estado: 'ok'` (acabou de passar no teste), sem uma segunda chamada.
  - O teste usa uma resposta de no máximo 16 tokens (o mínimo aceito) com `store: false`; na Anthropic, `max_tokens: 1`.
  - Testes: `AiKeyCard.test.tsx` (uma chamada só, mesmo com foco na aba) e `AssistantChat.test.tsx` (o chat não testa a chave).
- **Nono dígito:** só na exibição do número da instância. Novos testes: DDD 55 (RS) correto; `phoneDigits` e `validatePhone` iguais; o cadastro continua recusando celular sem o 9. O número salvo não muda.

**Publicado:**
1. **0063:** antes, o remoto tinha `outbox_summary` idêntico ao da 0006 (md5 do `prosrc`), uma versão e a mesma assinatura. Aplicada por arquivo. Depois: a versão nova está no ar, uma só; `authenticated` executa e `anon` não. Na TICO: 3 "registro", 4 enviadas, 5 canceladas. A tabela não mudou e nenhum aviso ficou na fila para envio.
2. **Funções:** `supabase functions deploy assistant ai-credentials --use-api --remote=hbkbdqctelembzqiptpi --yes`. Resultado: `assistant` **v6** e `ai-credentials` **v5**, ACTIVE, `verify_jwt` true. Só esses 3 arquivos de função mudaram; o resto igual ao commit. As versões anteriores estão guardadas no scratchpad (`funcoes-antes-etapa4/`) e no git (`HEAD`).
3. **Front:**
   - Cópia limpa de produção (`barberia-7zliaiz0k`) com os 13 arquivos da Etapa 4 inteiros, mais os testes deles.
   - `Shell.tsx`, `Shell.test.tsx` e `Home.tsx` receberam **só** os trechos da F03/F15 sobre a versão de produção; a marca "Ordem" não foi junto (conferido: 0 referências).
   - Na cópia: `tsc` 0, 724 testes do front, build ok; sem `.env`, `node_modules` e `dist`.
   - Deploy **`barberia-p1llg2q3b`** (Production, Ready).
   - A landing "Ordem" e a 0057 **não** foram publicadas.

**Validação em produção (TICO, conta do dono; nenhum dado criado, nenhuma mensagem enviada):**

| Item | Resultado |
|---|---|
| F07 | card: "OpenAI: a chave salva não está funcionando · O provedor recusou esta chave" (`key_rejected` = 401). Causa confirmada: chave ••••nakA inválida ou revogada. Respostas da Lara: BLOQUEADO até a pessoa trocar a chave |
| F12 | Mensagens: resumo "Na fila" 0 / Enviadas 4; filtros Todas (12), Enviadas (4), Canceladas (5); 3 cancelamentos como "Não sai pelo WhatsApp" |
| F18 | Notificações: número conectado no formato `+55 64 9xxxx-xxxx` (com o 9); nenhum no formato sem o 9 |
| F03 | 1 barbearia: sem seletor; chip "Babearia do TICO" |
| F15 | `/servicos` com o botão da Lara: o conteúdo tem o espaço extra no fim |
| F14 | Novo serviço: os avisos aparecem; ao digitar o nome, o aviso do nome some e o da duração fica; fechado sem salvar (continuam 3 serviços) |
| F19 | tela de cadastro não conferida em produção: as sessões abertas redirecionam, e não saí das contas. Coberto por `auth-flow.test.tsx` |

**Regressão final:** `vitest` 113 arquivos / **1387** testes, código 0, sem erros não tratados (`evidencias/auditoria-completa/vitest-etapa4-final.txt`); `tsc -b` 0; `eslint` 0 erros (26 avisos antigos); `build` ok.

**Reversão:**
- Front: promover `barberia-7zliaiz0k`.
- Funções: publicar as versões guardadas (`git show HEAD:supabase/functions/{assistant,ai-credentials}/index.ts` e `_shared/assistant.ts`).
- Banco: `supabase/aplicar/reverter-0063.sql`.
- Combinações antigas e novas funcionam entre si.

## Checklist consolidado da Etapa 5 (o que ainda precisa de evidência)

**Ações de uma pessoa (o agente não faz):**
- [ ] **F07:** trocar a chave da OpenAI em Configurações › Assistente. Depois, o card deve dizer "conectada e funcionando" e a Lara deve responder com dados da TICO (agenda do dia, recebido do mês = R$ 0,00 em novembro).
- [ ] **F01:** cadastro por e-mail e "esqueci a senha", com o link aberto em outro navegador.
- [ ] **F09/F20:** acompanhar o primeiro atendimento real pago e repassado:
  - a prevista nasce na conclusão;
  - o parcial libera a parte;
  - o repasse paga o liberado;
  - o "Meus ganhos" do barbeiro bate.

**Validações na tela (produção):**
- [ ] **F03:** conta com 2 barbearias: trocar pelo seletor e conferir agenda, financeiro, Lara e Realtime da unidade certa. Na volta, a escolha deve continuar guardada.
- [ ] **F19:** cadastro (`/painel/criar-conta` ou `/<slug>/criar-conta`), sem sessão aberta: a máscara deve aparecer ao digitar.
- [ ] **F15:** num celular de verdade: o último card de Financeiro › Despesas não fica sob o botão da Lara.
- [ ] **F20:** Meus ganhos com uma conta de barbeiro (só os próprios valores).
- [ ] **F10:** o aviso de assinatura com uma barbearia bloqueada (ambiente isolado).
- [ ] **F06:** percorrer cada tela depois de cada ação (concluir, pagar, estornar, repassar, despesa) na mesma sessão.

**Entre sessões (Realtime):**
- [ ] reserva nova em produção depois da correção do CSP (só cancelamentos foram medidos);
- [ ] financeiro entre sessões: pagamento, estorno, repasse, despesa (precisa de ambiente isolado);
- [ ] exclusão de despesa, regra de comissão e bloqueio de horário (hoje: só ao abrir a tela; decidir se basta);
- [ ] resposta SIM/NÃO do WhatsApp aparecendo em Mensagens ao vivo.

**Infra e decisões:**
- [ ] **Ambiente isolado** (sem Docker, por decisão; avaliar um projeto Supabase de teste).
- [ ] **0057** (saída e exclusão da equipe): já corrigida para repasse parcial; publicar o front dela ANTES e aplicar só com autorização.
- [ ] **F12** como funcionalidade (cancelamento, reagendamento e conclusão pelo WhatsApp): só com aprovação. Antes, cancelar os 3 `reserva_cancelada` pendentes de teste da TICO (do número do usuário).
- [ ] **F17:** decidir quando publicar a landing e marca "Ordem" (separada das correções).
- [ ] **Risco do CSP antigo em cache** (Etapa 2): some sozinho no próximo `index.html` novo; conferir uma vez.

**Revisão F01–F20 (sem dar por resolvido o que não tem evidência):**

| ID | Estado | Evidência / pendência |
|---|---|---|
| F01 | publicado e validado (Google) | falta e-mail: cadastro e nova senha (pessoa) |
| F02 | publicado e validado | — |
| F03 | publicado (1 barbearia validada) | ver com duas barbearias reais |
| F04 | publicado e validado | — |
| F05 | publicado e validado (reservas e cancelamentos) | financeiro entre sessões e reserva nova depois do CSP: pendentes |
| F06 | publicado | não percorri cada tela depois de cada ação |
| F07 | publicado; causa confirmada (chave recusada, 401) | trocar a chave (pessoa) e ver a Lara responder |
| F08 | publicado e validado | — |
| F09 | publicado e validado (estrutura e telas) | primeiro repasse real acompanhado pelo dono |
| F10 | publicado | ver o aviso em produção com uma barbearia bloqueada |
| F11 | não é defeito (dado apagado) | — |
| F12 | não implementado (funcionalidade) | apresentação publicada e validada |
| F13 | validado, sem correção | — |
| F14 | publicado e validado | — |
| F15 | publicado e validado (classe) | conferir num celular de verdade |
| F16 | falso positivo (teste) | — |
| F17 | por decisão | lista acima |
| F18 | publicado e validado | — |
| F19 | publicado (teste) | ver a tela de cadastro sem sessão |
| F20 | publicado e validado | Meus ganhos (barbeiro) na tela |

**Regressões procuradas e não encontradas:** a regressão completa passou. As suítes das Etapas 1–3 continuam verdes: F04 `financeiro-fonte-unica`, F09/F20 `comissao-disponivel`, F05 `sync.test` e `realtime-publicacao`, F02 `assinatura-sem-cobranca` e o CSP `seguranca`. O cache por barbearia (F03) não altera as chaves da Etapa 2.

**Pendências mantidas:**
- cadastro e recuperação por e-mail;
- ambiente isolado;
- sincronização financeira entre sessões;
- respostas do WhatsApp ao vivo;
- exclusão de despesa entre sessões;
- regra de comissão e bloqueio de horário entre sessões;
- reserva nova em produção depois do CSP;
- Meus ganhos (barbeiro) na tela;
- primeiro repasse real;
- 0057 não aplicada (publicar o front antes, como diz o arquivo);
- F12 como funcionalidade futura. Antes de ativar qualquer envio novo, cancelar os avisos pendentes antigos de teste (3 `reserva_cancelada` da TICO, do seu número), para não dispararem.

## Etapa 5 — Auditoria final: checklist e andamento (2026-11-27)

**Ambiente isolado (prioridade 1):** nesta máquina não há Docker, OrbStack, Colima, Podman nem Homebrew (M1, 16 GB, 56 GB livres; Supabase CLI 3.0.0; o projeto não tem `supabase/config.toml`). **Depende de uma instalação do usuário** (ver relatório). Com ela, o plano é:
1. `supabase init` + `supabase start` numa cópia no scratchpad, com todas as migrations de produção (sem a 0057); e-mails ficam no Mailpit local, sem envio real.
2. Front local apontando para o Supabase local (variáveis de ambiente na linha de comando; o `.env` de produção não é usado).
3. Navegador automatizado (`playwright-core`) em 1440 px e 390 px, com 2 barbearias, 2 donos, 2 barbeiros e 3 clientes fictícios.
4. Ciclo completo e variações (cancelamento, reagendamento, parcial, estorno, despesas, comissão fixa); sincronização entre sessões; troca de barbearia; reconexão; permissões.
5. Limpeza: `supabase stop --no-backup` (nada toca produção).

**Testes seguros já feitos (produção, só leitura, sem login):**

| Verificação | Resultado |
|---|---|
| Inventário de rotas | 27 padrões em `src/routes.tsx`, cerca de 44 endereços concretos (abas no caminho e páginas da barbearia) |
| Visitante lendo 20 tabelas sensíveis (`profiles`, `bookings`, `payments`, `refunds`, `commissions`, `payouts`, `financial_ledger`, `expenses`, `expense_events`, `outbox_events`, `inbound_webhook_events`, `ai_credentials`, `barbershop_fiscal`, `professionals`, `audit_logs`, `account_deletion_requests`, `media_uploads`, `calendar_credentials`, `invites`, `memberships`) | **20/20 recusadas** (401 `42501`) |
| Visitante chamando `finance_report`, `commission_totals`, `outbox_summary`, `create_payout`, `delete_my_account` | **5/5 recusadas** (401 `permission denied`) |
| `get_public_shop` (página pública) | 15 chaves de topo; o único contato é o `telefone` comercial da barbearia (já público em Contato); profissionais só com id, nome, foto e serviços |
| CSP em produção | `connect-src` com `wss://hbkbdqctelembzqiptpi.supabase.co`; WebSocket do Realtime **aberto**, **0** violações de CSP |
| Celular (390 px) | NÃO FEITO: a janela do Chrome não redimensiona (2 tentativas). Vai para o ambiente isolado. Em 1920 px, o último card de Despesas termina acima do botão da Lara (758 px × 774 px) |

**Checklist final:**
- [x] **Ambiente isolado:** sem Docker, por decisão do usuário. Cenário fictício isolado no próprio Supabase pela CLI (2 barbearias QA, sem WhatsApp, TICO intocada), com autorização, e limpeza total no fim.
- [x] Simulação completa (11 passos) e variações: cancelamento, reagendamento, pagamento parcial, estorno parcial e após repasse, despesas, comissão fixa e percentual.
- [x] Sincronização entre sessões: reservas, pagamentos, comissões, repasses, despesas (paga e revertida).
- [x] **Exclusão de despesa** entre sessões: **não chega ao vivo** (medido; N2).
- [x] **Bloqueio** entre sessões: **não chega ao vivo** (medido; N3). Regras de comissão: mesma causa, pelo código.
- [x] Troca de barbearia com 3 unidades (dono, dono e barbeiro), papel por unidade, escolha guardada, volta sozinha quando a unidade some.
- [x] Aviso de assinatura (F10) e página pública indisponível (F08), com uma barbearia QA suspensa.
- [x] Meus ganhos do barbeiro: valores certos, mas **sem atualização ao vivo** (N1).
- [x] Interface no celular (500 px, layout de celular): sem sobreposição do botão da Lara e da barra inferior.
- [x] Segurança: visitante sem acesso a 20 tabelas e 5 funções; isolamento por barbearia e por papel.
- [x] CSP e Realtime em produção; **reserva nova em produção depois do CSP: 1,37 s** (pendência da Etapa 2 fechada).
- [ ] Lara com chave válida (**humano**: trocar a chave)
- [ ] Respostas do WhatsApp ao vivo (**humano**: responder SIM/NÃO a um lembrete real)
- [ ] Cadastro e recuperação de senha por e-mail; máscara no cadastro (**humano** ou navegador sem sessão: o agente não digita senha e não sai das contas do usuário)

## Etapa 5 — Resultado (2026-11-27)

**Ambiente:** cenário fictício no Supabase de produção, isolado em 2 barbearias QA, com autorização.
- **QA E5 Centro:** a conta do usuário é dona.
- **QA E5 Norte:** dona fictícia; a conta do usuário é barbeiro.
- **Contas fictícias:** 3 clientes, criadas por SQL, sem senha; as ações delas foram por SQL com a identidade de cada uma.
- Nenhuma mensagem enviada (sem WhatsApp nas QA e sem consentimento).
- Scripts em `evidencias/auditoria-completa/etapa5/`.

**Ciclo completo (produção, na tela, sem recarregar):**

| Passo | Resultado |
|---|---|
| 1. Cliente cria conta | **BLOQUEADO na tela** (precisa de senha/e-mail; contas fictícias criadas por SQL) |
| 2. Cliente reserva (página pública da QA Centro, Carlos, 19:00) | aprovado |
| 3. Outro cliente no mesmo horário | recusado `slot_taken` (Centro e Norte); no horário bloqueado também |
| 4. Dono recebe a reserva | **1,46 s** sem recarregar |
| 5. Barbeiro recebe (Norte, card da conta do usuário) | **0,71 s** sem recarregar; o horário alterado também chegou ao vivo |
| 6. Atendimento concluído | pelo barbeiro (Norte) e pela dona (Centro) |
| 7. Pagamento | parcial R$ 25 + R$ 25 (Centro); R$ 20 + R$ 20 (Norte); pagamento declarado por engano descartado |
| 8. Comissão liberada | 40% de R$ 50: prevista R$ 20, liberada R$ 10 → R$ 20; fixa R$ 15 (Rafa) com estorno de R$ 10 em R$ 33,33: liberada **R$ 10,50** |
| 9. Repasse | R$ 10 + R$ 10 (Carlos); R$ 10,50 (Rafa); o botão "Repassar" acompanhou os pagamentos ao vivo |
| 10. Barbeiro consulta os ganhos | Disponível / Aguardando / Já repassado / "1 repasse recebido" **corretos**, mas só ao recarregar (N1) |
| 11. Relatórios | Resumo: Receita **R$ 73,33**, Previsto R$ 83,33, Custos R$ 0, não repassadas **R$ 4,50**, já repassadas **R$ 30,50**, Resultado **R$ 38,33**; Início Recebido R$ 73,33; Análises receita confirmada R$ 73,33; movimentações completas |
| Estorno depois do repasse | recusado na tela ("o estorno exige ajuste manual"); nada gravado |
| Reagendar / cancelar (dono) | 10:00 → 11:00; cancelado; o horário livre de novo |
| Despesa | criada → paga (Custos R$ 100 na outra aba em **1,43 s**) → revertida (R$ 0 em **0,87 s**) → excluída (outra aba **não** atualizou: N2) |
| Bloqueio por outro aparelho | aparece só ao recarregar (N3); a reserva no bloqueio é recusada |
| Sincronização financeira entre abas (dono) | Receita **0,79 s**; Comissões **0,74 s**; Repasses ao vivo |

**Produção sem dado fictício:** reserva nova na TICO (cliente Maria, sem consentimento), que chegou ao painel em **1,37 s**; cancelada pela cliente, sumiu do painel em **0,95 s**; os 3 avisos ficaram cancelados por `sem_consentimento` (nada enviado).

**Rotas:** 27 padrões em `src/routes.tsx`, cerca de 45 endereços concretos. **37 abertos em produção nesta etapa ou na Etapa 4**, sem erro:
- painel: 22, com todas as abas;
- barbeiro: 3;
- públicas: 12, incluindo os redirecionamentos antigos e a barbearia inexistente.

Não abertos: 8 que exigem estar sem sessão ou um link de e-mail (`/painel/criar-conta`, `/painel/recuperar`, `/login`, `/painel`, `/auth/callback`, `/:slug/entrar`, `/:slug/recuperar`, `/e/:slug/minhas-reservas`).

**Novos achados:**

| ID | Achado | Gravidade | Causa | Proposta |
|---|---|---|---|---|
| N1 | Meus ganhos do barbeiro não atualiza ao vivo (pagamento e repasse) | P3 | o barbeiro não lê pagamentos nem o razão (RLS, correto); `commissions` e `payouts` fora do Realtime | publicar `commissions` e `payouts` e incluir no canal: o repasse chega ao vivo; o pagamento continua só ao abrir |
| N2 | Exclusão de despesa não chega a outra sessão | P3 | o Realtime não filtra exclusões por barbearia | registrar a exclusão em `expense_events` (com `barbershop_id`) e publicar essa tabela; ou aceitar (atualiza ao abrir ou ao voltar o foco depois de 5 min) |
| N3 | Bloqueio (e, pelo código, regra de comissão) não chega a outra sessão | P3 | tabelas fora do Realtime | publicar `blocks` e `commission_rules` (com `barbershop_id`) e incluir as chaves `blocks` e `rules` |
| N4 | "Registrar pagamento" grava num clique o valor restante já preenchido | P3 (observação) | o campo vem com o restante | fica "a confirmar" (não entra no caixa) e pode ser descartado; avaliar um passo de confirmação |
| N5 | Mensagem do estorno recusado diz "o repasse já foi feito" também quando o repasse foi parcial | P3 (texto) | mensagem anterior à 0062 | "parte da comissão já foi repassada" |
| N6 | Dados de teste anteriores em produção: `pentest-barbearia-a/b` e 3 contas `pentest-*@example.test` (18/11) | — | não criados por esta auditoria | remover só com autorização |
| N7 | `/acesso` com sessão de cliente aberta mostra a porta de login | P3 (observação) | — | conferir se deveria levar a Minhas reservas |

**Limpeza (confirmada):**
- Uma transação desligou só `financial_ledger_immutable` e `expense_events_immutable` e apagou pelo id as 2 barbearias QA e todas as suas linhas: 15 no razão, 2 no histórico de despesas, 5 pagamentos, 1 estorno, 3 comissões, 4 repasses, 4 reservas, serviços, profissionais, vínculos, assinaturas e registros.
- Religou os gatilhos e apagou as 4 contas fictícias.
- Conferência:
  - 0 restos nas 37 tabelas com `barbershop_id`;
  - 0 perfis, reservas e avisos fictícios;
  - gatilhos ligados;
  - TICO idêntica antes e depois (23 despesas, 0 pagamentos, 4 linhas no razão, 12 reservas, 2 vínculos);
  - a conta do usuário só com os vínculos originais.
- **Mantidos, de propósito (histórico da TICO):** as reservas de teste canceladas, a de hoje às 17:00 e as das Etapas 1–2, todas com a conta de cliente do usuário. Também os 2 lançamentos compensatórios da Etapa 1.

**Prontidão:** pronto para **piloto controlado** (poucas barbearias acompanhadas). **Ainda não** para venda aberta. O que falta para vender:
- cobrança real (os planos estão com `comercial = false`);
- SMTP próprio para os e-mails (o padrão do Supabase tem limite baixo por hora);
- validar cadastro e recuperação por e-mail;
- chave válida da Lara;
- avisos de cancelamento e reagendamento pelo WhatsApp (F12, funcionalidade);
- N1–N3 (atualização ao vivo para o barbeiro, despesas excluídas, bloqueios).

## Correções residuais (N1–N7) — 2026-11-27

| Achado | Causa | Correção | Teste (vermelho → verde) | Publicado |
|---|---|---|---|---|
| **N1** Meus ganhos ao vivo | o barbeiro não lê pagamentos nem o razão (RLS, correto); comissões e repasses fora da publicação | `realtime_signals` (0064): pagamento confirmado, estorno e repasse gravam um sinal com o card do atendimento; o barbeiro recebe só os do próprio card (RLS) | `sinais-realtime.test.ts` (N1, RLS) | **sim, validado** (0,45 s / 0,56 s) |
| **N2** exclusão de despesa | o Realtime não entrega exclusão com filtro | gatilho `after delete` em `expenses` grava sinal da barbearia | `sinais-realtime.test.ts` (N2) | **sim, validado** (0,83 s) |
| **N3** bloqueio e regra de comissão | fora da publicação, e a remoção é exclusão | gatilhos em `occupancies` (só `kind = 'block'`; a ocupação de reserva não gera sinal) e em `commission_rules`; a chave `rules` entra nas consultas operacionais | `sinais-realtime.test.ts` (N3); `sync.test.tsx` | **sim, validado** (0,44–0,83 s) |
| **N4** pagamento acidental | — | **sem mudança.** Já protegido: nasce "a confirmar" (fora do caixa até o 2º clique em *Confirmar pagamento*), *Descartar* desfaz, botão desativado enquanto grava, mesma chave até dar certo (clique duplo não duplica), excedente recusado no servidor | — | — |
| **N5** mensagem do estorno | texto anterior à 0062 | "A comissão deste atendimento já foi repassada, no todo ou em parte, e este estorno deixaria o repasse acima do que foi recebido. Faça o ajuste manualmente." | `finance/domain.test.ts` | **sim, validado na tela** |
| **N6** dados de pentest (18/11) | teste de segurança anterior | inventário só de leitura e `supabase/aplicar/pentest-limpeza.sql` (travas de id/slug/nome/e-mail, aborta se houver histórico financeiro ou vínculo fora; sem mexer em gatilhos). **Executado** (com autorização) | compila; a trava barra quando os dados não conferem (PGlite, teste temporário) | **limpo** (0 barbearias, 0 contas, 0 restos) |
| **N7** `/acesso` com sessão | os botões *Entrar*/*Criar conta* não faziam nada com a sessão aberta (o pop-up só abre sem sessão): defeito | com sessão de cliente e sem aviso do retorno (`?erro=`), vai para `/minhas-reservas` | `booking-pages.test.tsx` | **sim, validado** (com `?erro=` fica na porta) |

**Por que um sinal e não publicar as tabelas:**
- A exclusão (N2, N3) não chega filtrada pelo Realtime.
- O barbeiro (N1) não pode receber pagamento nem razão.
- Uma tabela só, pequena, no **mesmo canal**: nenhum canal novo, nenhuma consulta nova (o front já atualiza com espera de 300 ms).
- Só ids e o nome da tabela; sinais com mais de 1 hora saem no sinal seguinte.

**Inventário N6 (produção, só leitura):**
- 2 barbearias (`pentest-barbearia-a/b`, 18/11) e 3 contas `pentest-*@example.test`, sem vínculo nem reserva fora delas.
- 1 reserva, 1 pagamento não confirmado, 1 despesa, 2 ocupações, 2 avisos, 3 vínculos, 7 registros de auditoria, 2 slugs, 2 assinaturas.
- Razão e histórico de despesas: 0.

**Regressão:** `vitest` 114 arquivos / **1395** testes, código 0, sem erros não tratados (`evidencias/auditoria-completa/vitest-residuais.txt`); `tsc -b` 0; `eslint` 0 erros (26 avisos antigos); `build` ok. Reversão da 0064 conferida no PGlite.

**Arquivos:**
- Banco: `supabase/migrations/0064_sinais_realtime.sql`, `supabase/aplicar/0064.sql`, `supabase/aplicar/reverter-0064.sql`, `supabase/aplicar/pentest-limpeza.sql`.
- Front: `src/lib/sync.ts`, `src/features/finance/domain.ts`, `src/features/booking/pages/ClientBookings.tsx`.
- Testes: `supabase/tests/sinais-realtime.test.ts` (novo), `realtime-publicacao.test.ts`, `migracoes.test.ts`, `src/lib/sync.test.tsx`, `finance/domain.test.ts`, `src/tests/booking-pages.test.tsx`.
- Os 3 arquivos de front diferem da produção só por esta correção.

**Publicação (aguarda autorização):**
1. `supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0064.sql` (antes do front).
2. Front pela cópia limpa (`barberia-p1llg2q3b`) com os 3 arquivos e os testes.
3. Validar com sessões independentes:
   - excluir despesa e criar/remover bloqueio e regra numa aba, com a outra aberta;
   - pagamento e repasse com Meus ganhos aberto (pede um cenário QA como na Etapa 5, criado e apagado de novo);
   - `/acesso` logado.

**Reversão:** front `barberia-p1llg2q3b`; banco `supabase/aplicar/reverter-0064.sql`.

## Correções residuais — publicação e validação (2026-11-27, com autorização)

**Publicado:**
- **0064:** antes, a tabela, a função e os gatilhos não existiam e a publicação tinha as 6 tabelas. Depois: tabela com RLS e 1 política; 6 gatilhos; publicação com 7 tabelas; `anon` não lê; `authenticated` só lê (não insere); ninguém executa a função.
- **Front:** cópia limpa, com só `sync.ts`, `finance/domain.ts` e `ClientBookings.tsx` (mais os testes deles). Na cópia: `tsc` 0, 725 testes, build ok. Deploy **`barberia-dd2xkmqrc`**; antes, `barberia-p1llg2q3b`.

**Validação em produção (barbearias fictícias QA, recriadas e apagadas; nada enviado):**

| Item | Resultado | Consultas por evento |
|---|---|---|
| Canais | trocar de unidade: 1 `phx_leave` + 1 `phx_join`; o canal tem as 7 tabelas (com `realtime_signals`) | — |
| N1 pagamento confirmado → Meus ganhos (barbeiro) | 0,45 s sem recarregar (R$ 10 disponível / R$ 10 aguardando) | 2 (lista + totais) |
| N1 repasse → Meus ganhos | 0,56 s (já repassado R$ 10, "1 repasse recebido") | 2 |
| Isolamento | despesa excluída pela dona da Norte (sinal sem card): a tela do barbeiro **não** consultou nada | 0 |
| N2 despesa excluída na aba A → aba B | 0,83 s | 3 (as da própria tela) |
| N3 bloqueio criado / removido "em outro aparelho" | 0,83 s / 0,66 s | 2 |
| N3 regra criada / removida | 0,61 s / 0,44 s | 3 |
| N5 | estorno depois do repasse: mensagem nova; nada gravado | — |
| N7 | `/acesso` logado → `/minhas-reservas`; com `?erro=` fica na porta | — |
| Limpeza de 1 hora | 13 sinais envelhecidos para 2 h; o sinal seguinte apagou todos (sobraram só os 2 novos, 0 velhos) | — |

**Achado na validação e corrigido no código (0065, NÃO aplicada):** com a 0064, **apagar uma barbearia** que tem bloqueio ou regra falha, porque o sinal da cascata aponta para a barbearia já apagada (FK).
- Impacto: só exclusões administrativas de barbearia (o app não tem botão para isso). Nenhum dado de produção foi afetado.
- Correção: o sinal só é gravado se a barbearia existe. Teste em `sinais-realtime.test.ts` (vermelho → verde); suítes do banco 51/51.
- A aplicação em produção foi **negada pelo controle de permissões** (migration nova, fora da autorização) e **aguarda o usuário**: `supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/0065.sql`.
- Enquanto isso, as limpezas apagaram antes os bloqueios e as regras das barbearias a remover.

**Limpezas (confirmadas):**
- **Pentest:** antes, reconferidos ids, nomes, donos, vínculos (nenhum fora), reservas de terceiros (0), razão, histórico de despesas e pagamentos confirmados (0). O script ganhou só a remoção prévia do bloqueio e das regras das próprias barbearias de pentest. Resultado: 0 barbearias, 0 contas, 0 restos nas 37 tabelas.
- **QA:** a mesma transação da Etapa 5, com os ids buscados por slug, nome e dono. Resultado: 0 barbearias, 0 contas, 0 linhas no razão, 0 sinais, gatilhos religados, TICO idêntica (23 despesas, 0 pagamentos, 4 linhas no razão, 12 reservas, 2 vínculos). Restos: 0 nas 37 tabelas; 0 contas `@example.test` em produção; 0 sinais.

**Regressão final:** `vitest` 114 arquivos / **1397** testes, código 0, sem erros não tratados (`evidencias/auditoria-completa/vitest-final.txt`); `tsc -b` 0; `eslint` 0 erros (26 avisos antigos); `build` ok. Scripts em `evidencias/auditoria-completa/etapa5/` (`r-*.sql.txt`).

**Reversão:**
- Front: `barberia-p1llg2q3b`.
- Banco: `supabase/aplicar/reverter-0064.sql`, que também desfaz a 0065 se for aplicada.

## Relatório final consolidado da auditoria (2026-11-27)

**Resolvidos e validados em produção:**
- F01: login Google;
- F02: teste vencido sem cobrança;
- F03: várias barbearias;
- F04: receita única;
- F05/F06: sincronização (inclui N1–N3);
- F07: estado real da chave da Lara;
- F08: reserva indisponível avisada antes;
- F09/F20: comissão prevista × disponível e totais no banco;
- F10: aviso de assinatura;
- F12: só a apresentação;
- F14: aviso do formulário;
- F15: celular;
- F18: nono dígito;
- N5 e N7.

**Resolvido em produção por teste automatizado, sem conferência na tela:** F19 (máscara no cadastro; a tela não foi aberta sem sessão).

**Validados sem correção ou sem defeito:**
- F13: arredondamento;
- F11: dado apagado pelo próprio painel;
- F16: falso positivo;
- N4: proteção já existente.

**Limpezas feitas:** QA_AUDIT (Etapa 1), cenários QA (Etapa 5 e residuais) e pentest (N6).

**Validações pendentes:**
- **De uma pessoa:**
  - trocar a chave da OpenAI e ver a Lara responder com dados reais (F07);
  - cadastro e recuperação de senha por e-mail (F01);
  - máscara no cadastro sem sessão aberta (F19);
  - responder SIM/NÃO a um lembrete real e ver em Mensagens ao vivo;
  - celular de verdade (o teste foi em 500 px no navegador);
  - primeiro atendimento real pago e repassado.
- **Do agente, com autorização:** aplicar a **0065**.
- **Por decisão:** a 0057 (saída e exclusão da equipe, já corrigida para repasse parcial; publicar o front antes).
- **Histórico mantido na TICO:** reservas de teste canceladas com a conta de cliente do usuário (Etapas 1, 2 e 5) e os 2 lançamentos compensatórios da Etapa 1.

**Funcionalidades futuras (fora do escopo da auditoria):**
- cobrança real (planos `comercial = false`);
- SMTP próprio;
- envio pelo WhatsApp de cancelamento, reagendamento e conclusão (F12; antes, cancelar os avisos pendentes de teste da TICO);
- publicar a landing e a marca "Ordem" (F17).

**Prontidão:** pronto para **piloto controlado**. Para vender, faltam cobrança, SMTP próprio, validar os e-mails, a chave da Lara e (desejável) os avisos de cancelamento e reagendamento pelo WhatsApp.

## Missão final — estabilização e preparação comercial: checklist (2026-11-27)

- [x] **E1** 0065 aplicada e validada (exclusão de barbearia fictícia com bloqueio e regra); estado de F01–F20 e N1–N7
- [x] **E2** Vercel (deploys, builds, logs, variáveis, redirecionamentos) e Supabase (advisors, inspect, RLS, filas, órfãos, migrations)
- [x] **E3** pendências técnicas possíveis (F19 sem sessão, celular, 0057 preparada, resíduos de teste seguros); o resto registrado para o usuário
- [x] **E4** preparação comercial: 4.1 cobrança, 4.2 e-mails, 4.3 WhatsApp (com os 3 avisos de teste tratados), 4.4 landing Ordem (análise, sem publicar)
- [x] **E5** qualidade: varredura (logs, temporários, segredos, testes que tocam produção), 26 avisos do ESLint
- [x] **E6** validação final completa (testes, tsc, eslint, build, logs)
- [x] **E7** commits locais por responsabilidade (sem push)
- [x] **E8** `RELATORIO_FINAL_PROJETO.md`, plano e `CLAUDE.md`

**Resultado da missão final (detalhes em `RELATORIO_FINAL_PROJETO.md`):**
- **0065:** aplicada, com o remoto antes igual à 0064; exclusão de barbearia fictícia com bloqueio e regras validada em produção (3 sinais antes, 0 depois); nenhum resto.
- **Vercel:** 0 respostas ≥ 400 em 12 h; build ok; bundle sem segredos; 9 variáveis de servidor não usadas (remoção é decisão do proprietário).
- **Supabase:** segurança limpa; 4 crons sem falha; fila vazia.
  - A 0057 já estava no remoto: só `get_leave_summary` antiga, com a diferença pronta.
  - O `evolution-webhook` gravava em tabelas inexistentes; o código morto foi removido, e vale ao publicar a função.
- **Resíduos:** as 5 reservas de teste da TICO e seus 15 avisos foram removidos (inclui os 3 cancelamentos pendentes); a fila ficou sem pendentes.
- **Landing:** `meta description` e Open Graph; miniaturas sob demanda (as outras imagens já eram).
- **Qualidade:** trava de rede nos testes (0 chamadas externas); os 26 avisos do ESLint são todos de recarregamento em desenvolvimento.
- **Validação:** 1398/1398, tsc, eslint 0 erros, build.
- **Commits:** 12 commits locais (11 de código, cada um compila sozinho, mais a documentação), sem push.

## Encerramento técnico (2026-11-27, autorizado)

- [x] **0057:** `supabase/aplicar/diferenca-0057-resumo-saida.sql` aplicada. `get_leave_summary` agora desconta
  `repassado_centavos`; md5 do código igual ao da migration; 1 versão; `security definer`; só `authenticated` executa.
- [x] **Webhook:** `evolution-webhook` v6 publicada (`--no-verify-jwt`, como a v5). A v5 baixada era idêntica ao código
  anterior a `80d8d65`; a única diferença publicada são as 163 linhas mortas removidas, e os `_shared` são iguais.
  GET → 405, POST sem segredo → 401. Nenhum envio novo: `outbox-worker` intocado, fila vazia.
- [x] **Logs:**
  - Vercel: 283 requisições em 12 h, nenhuma ≥ 400; produção segue `barberia-dd2xkmqrc`.
  - Supabase: 4 rotinas sem falha em 7 dias; fila sem pendentes nem falhas; 0 sinais antigos; 0 eventos recebidos sem
    tratamento; nenhuma consulta longa ou trava.
- [x] **Segredos da Vercel:** são 13 (as 9 listadas + `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`,
  `S3_SECRET_ACCESS_KEY`), nenhum usado. Mantidos.
- [x] **Push sem produção:** a Vercel está ligada ao GitHub com produção = `main`. `git.deploymentEnabled` no
  `vercel.json` (`2ea5ccc`) impede a prévia da landing Ordem nesta branch. Sem merge na `main`.
- [x] **Commits e push:** `2ea5ccc` e a documentação, enviados com os 12 anteriores para `origin/seguranca/auditoria-run-2`.

## Achados

### F01 — Login Google em produção volta para localhost · P0
- **Status:** APLICADO E VALIDADO EM PRODUÇÃO (Google: painel e cliente). Pendente só a validação por e-mail (cadastro e nova senha), que depende do usuário.
- **Causa confirmada:** o app pede `redirect_to=https://barberia-ai.vercel.app/auth/callback?area=painel` e o Supabase devolve para `http://localhost:5173/?code=…`. É o comportamento do Supabase quando o retorno não está em Redirect URLs: ele troca pela Site URL, que hoje é `http://localhost:5173`.
  - No código, todos os fluxos montam o retorno com `window.location.origin` (`src/features/auth/services/auth.ts:15-17`): Google (l. 29), cadastro (l. 55) e nova senha (l. 87), nas áreas painel e cliente.
  - Cadastro e nova senha usam `{{ .RedirectTo }}` nos modelos de e-mail e dependem da mesma lista.
  - O Google (Authorized redirect URI = callback do Supabase) está certo: o fluxo chega ao Supabase.
- **Solução mínima:** só configuração (ação humana 1). **Nenhum código alterado.**
- **Arquivos alterados:** nenhum.
- **Testes:** reprodução no navegador (auditoria).
- **Pendente de validação:**
  - em produção: Google no painel (`/painel/entrar`) e na porta do cliente (`/:slug/entrar`);
  - cadastro com confirmação e link de nova senha (dependem do SMTP e da caixa de e-mail).

### F02 — Teste grátis vencido bloqueia tudo sem cobrança · P0
- **Status:** APLICADO E VALIDADO EM PRODUÇÃO (regra aprovada; 0058 aplicada; reserva real na TICO confirmada e cancelada).
- **Causa confirmada:** `private.subscription_allows` (`0008_planos.sql:62-78`) dá `trial` vencido = bloqueado. Nenhum plano é `comercial` (cobrança inexistente), então não há como regularizar.
- **Regra proposta (mínima, reversível):** só `subscription_allows` muda.
  - `trial` vencido não bloqueia enquanto o plano da barbearia tiver `comercial = false`.
  - `suspensa` e `cancelada` continuam bloqueando.
  - `inadimplente` mantém a carência de 7 dias.
  - Limites (`max_profissionais`), permissões e isolamento não mudam.
  - Nenhuma assinatura é alterada (continuam `trial`).
  - Quando a cobrança existir, `update plans set comercial = true` reativa o vencimento, sem migration.
  - Desfazer: reaplicar a função da 0008.
- **Arquivos:** `supabase/migrations/0058_teste_sem_cobranca.sql`, `supabase/aplicar/0058.sql` (com transação), `supabase/tests/migracoes.test.ts` (lista e deriva).
- **Testes (PGlite, todas as migrations):** `supabase/tests/assinatura-sem-cobranca.test.ts`, **6/6**. Primeiro vermelho (`subscription_inactive` com teste vencido), depois verde. Cobre:
  - teste em dia;
  - vencido sem cobrança libera reserva, ativação, `permite_novos` e página pública;
  - vencido com plano comercial volta a bloquear;
  - suspensa e cancelada bloqueiam;
  - inadimplente após 8 dias bloqueia;
  - limite de 5 profissionais continua.
  - `planos.test.ts` original segue verde.
- **Pendente de validação:** depois de aplicar, reservar na TICO pela página pública com destinatário autorizado (no ambiente isolado ou com autorização) e conferir o aviso sumindo no painel.

### F03 — Dono com várias barbearias só gerencia a primeira · P1
- **Status:** PUBLICADO E VALIDADO EM PRODUÇÃO com 3 unidades (TICO dona, QA dona, QA barbeiro): seletor, papel por unidade, escolha guardada e retorno sozinho quando a unidade some (Etapa 5).
- **Causa:** confirmada no código. `useActiveBarbershop.ts:39` usa `staff[0]`; `fetchMyBarbershops` (`home/api.ts:16-34`) não tem `order by`. O banco permite até 3 barbearias por dono (`shop_limit`), então é bug, não regra.
- **Solução mínima:** `order` na consulta, mais a barbearia escolhida guardada e o seletor no chip do cabeçalho.
- **Observação:** a conferência da Etapa 1 mostrou que a conta dona da TICO também tem um vínculo `cliente` na TICO; o filtro `staff` ignora esse vínculo, sem efeito hoje.

### F04 — Duas receitas no mesmo mês (Financeiro › Resumo) · P1
- **Status:** APLICADO E VALIDADO EM PRODUÇÃO (0061, 2026-11-27). Ver "Etapa 3 — Resultado".
- **Causa confirmada:** lançamento de R$ 100 no razão sem o pagamento nem a reserva (apagados direto no banco); o card lia o razão e as telas, `payments`.

### F05 — Sem atualização entre sessões/abas · P1
- **Status:** VALIDADO EM PRODUÇÃO: reservas (1,37–1,46 s), cancelamento (0,95 s), barbeiro (0,71 s) e financeiro entre sessões do dono (0,74–1,43 s). Não chegam ao vivo: Meus ganhos do barbeiro (N1), exclusão de despesa (N2), bloqueio e regra (N3).
- **Causa confirmada:** `staleTime` de 5 min (`src/app/providers.tsx:14`), sem Realtime nem `refetchInterval`; provado no navegador.
- **Nota:** analisar as dependências reais (reservas, pagamentos, despesas, repasses…), não só `bookings`.

### F06 — Invalidação incompleta depois das ações · P1
- **Status:** VALIDADO EM PRODUÇÃO no ciclo completo (Resumo, Comissões, Repasses, Início e Análises coerentes depois de cada ação).
- **Causa:** confirmada no código (`Agenda.tsx:72-76`; chaves nunca invalidadas: `home-bookings`, `customer-bookings`, `analytics*`, `service-sales`). Matriz completa no relatório, seção C.

### F07 — Lara recusa a chave e o card diz "conectada" · P1
- **Status:** PUBLICADO E CAUSA CONFIRMADA (funções `assistant` v6 e `ai-credentials` v5 + front). O card de produção mostra "OpenAI: a chave salva não está funcionando — o provedor recusou esta chave" (`key_rejected` = HTTP 401): a chave ••••nakA está inválida ou revogada. Resolver = trocar a chave em Configurações (pessoa). Respostas com dados reais: BLOQUEADO até a chave nova.
- **Causa provável:** 401/403 do OpenAI vira `key_rejected` (`_shared/assistant.ts:163`); pode ser chave revogada ou falta de acesso ao modelo `gpt-6-astra`. A causa exata só aparece com o log do provedor.
- **Ação humana futura:** conferir a chave e o acesso ao modelo no painel do OpenAI; trocar a chave em Configurações.

### F08 — Cliente só descobre o bloqueio no fim da reserva · P1
- **Status:** VALIDADO EM PRODUÇÃO (Etapa 5: com a barbearia QA suspensa, a página pública mostra "Agendamento indisponível" antes da reserva).
- **Causa confirmada:** `get_public_shop` não informava o estado operacional; a mensagem de `subscription_inactive` era escrita para o dono.
- **Solução mínima:**
  - **0059:** `get_public_shop` passa a devolver `aceita_reservas`, a mesma regra do gatilho (`private.subscription_allows`). Só acrescenta uma chave ao JSON.
  - **`PublicShop.tsx`:** com `aceita_reservas = false`, mostra o `EmptyState` que já existia, "Agendamento indisponível — Esta barbearia não está recebendo reservas pelo site no momento. Fale com ela pelo WhatsApp ou telefone.", e o *Reservar* leva até o aviso em vez de abrir a reserva. Sem a chave (banco sem a 0059), nada muda.
  - **Mensagem neutra de `subscription_inactive`** (`booking/domain.ts`): "Esta barbearia não está recebendo novas reservas no momento."
  - **O gatilho do banco continua sendo a validação definitiva.**
- **Arquivos:** `supabase/migrations/0059_reserva_publica_disponivel.sql`, `supabase/aplicar/0059.sql`, `src/features/booking/pages/PublicShop.tsx`, `src/features/booking/domain.ts` (tipo e mensagem), `src/features/booking/pages/PublicShop.test.tsx` (novo), `src/features/booking/domain.test.ts`.
- **Testes:**
  - `PublicShop.test.tsx` **2/2**: o aviso aparece e *Reservar* não abre o pop-up; sem a chave, abre como antes. Vermelho, depois verde.
  - `domain.test.ts`: mensagem nova. Vermelho, depois verde.
  - `assinatura-sem-cobranca.test.ts`: `aceita_reservas` falso para suspensa, cancelada e plano comercial vencido.
- **Pendente de validação:** aplicar a 0059 e publicar o front; ver o aviso numa barbearia bloqueada (ambiente isolado).

### F09 — Comissão de atendimento concluído e não pago entra no repasse · P2
- **Status:** VALIDADO EM PRODUÇÃO no ciclo real (QA): parcial, fixa proporcional (R$ 10,50), repasses parciais, estorno recusado depois do repasse.
- **Evidência:** QA-DB-04 e QA-DB-10.

### F10 — Restrições do plano incoerentes; dono sem aviso prévio · P2
- **Status:** VALIDADO EM PRODUÇÃO com uma barbearia QA suspensa (aviso no painel; página pública indisponível).
- **Regra documentada (coerente):** a assinatura bloqueia o que **gera atendimento**: reservas (públicas e manuais, gatilho em `bookings`) e ativar profissional (gatilho em `professionals`). Cadastro de serviços, dados, fotos e configurações continua livre, para o dono preparar a barbearia e regularizar. Com a 0058, o teste vencido sem cobrança deixa de bloquear.
- **Solução mínima:** aviso no `Shell`, só para a gestão e na área do painel: "Assinatura inativa: novas reservas e novos profissionais estão bloqueados. *Ver plano*". Usa a regra do servidor (`get_plan_usage.permite_novos`) e a mesma chave de cache de Equipe e Plano (`["plan-usage", id]`, mesma função).
- **Arquivos:** `src/app/Shell.tsx`, `src/app/Shell.test.tsx`.
- **Testes:** `Shell.test.tsx` mostra o aviso com link `/mais`; sem restrição, nada; barbeiro nem consulta (vermelho, depois verde).
- **Evidência:** no navegador, `localhost:5173/dashboard` da TICO mostra o aviso no topo do painel.

### F11 — Central de mensagens: lista vazia com 9 respostas · P2
- **Status:** NÃO É DEFEITO DE CÓDIGO (confirmado no banco): 57 mensagens apagadas pela gestão (`delete_outbox_event`, `audit_logs` `outbox.deleted`, 06/11–18/11, todas pela conta dona). As respostas ficam em outra tabela.
- **Hipótese:** `outbox_events` da TICO apagados ou escondidos (a consulta não filtra data). Precisa de consulta só de leitura no banco.

### F12 — Cancelamento, reagendamento e conclusão não saem pelo WhatsApp · P2
- **Status:** NÃO IMPLEMENTADO (funcionalidade). Apresentação corrigida e PUBLICADA (0063 + front): em produção, "Na fila" 0 e os 3 cancelamentos de teste como "Não sai pelo WhatsApp". Nada foi enviado.

### F13 — Arredondamento por atendimento · P2
- **Status:** VALIDADO, sem correção. Consistente no banco e nas telas (Etapa 3 — Resultado).

### F14 — Avisos do formulário de serviço não somem ao corrigir · P3
- **Status:** PUBLICADO E VALIDADO EM PRODUÇÃO (o aviso do nome some ao digitar, o da duração fica; nada salvo).

### F15 — Botão da Lara cobre os cards no celular · P3
- **Status:** PUBLICADO E VALIDADO EM PRODUÇÃO a 500 px (layout de celular): conteúdo até 595 px, botão 603–659 px, barra 682 px.

### F16 — Página pública sem serviços · P3
- **Status:** FALSO POSITIVO, confirmado por teste (`PublicShop.test.tsx`: sem serviços, mostra "Esta barbearia ainda não cadastrou serviços."). Nada alterado.
- **Nota da Etapa 1:** o código já mostra "Agendamento indisponível — Esta barbearia ainda não cadastrou serviços." abaixo do site (`PublicShop.tsx`). A captura da auditoria pode ter cortado essa parte. Pode ser falso positivo.

### F17 — Produção (Vercel) atrás do código local · P3
- **Status:** POR DECISÃO: a landing/marca "Ordem" e outras mudanças locais não vão para produção (lista em "Etapa 4 — Resultado").
- As correções da Etapa 1 no front (F08, F10) também só chegam a produção com o deploy.

### F18 — WhatsApp conectado exibido sem o nono dígito · P3
- **Status:** PUBLICADO E VALIDADO EM PRODUÇÃO (número conectado com o 9; só exibição, número salvo intacto).

### F19 — Cadastro: WhatsApp sem máscara · P3
- **Status:** PUBLICADO; validado por teste. Tela de cadastro em produção não conferida (as sessões abertas redirecionam; não saí das contas do usuário) (Etapa 5).

---

## Ambiente seguro de testes (Tarefa 4)

**Decisão do usuário (2026-11-26):** não instalar Docker/OrbStack; testar pelo CLI do Supabase e pelo navegador. Docker e OrbStack não estão instalados. Por isso **não existe Supabase local**, e o localhost continua ligado ao banco de produção, ou seja, **não é ambiente isolado**.

**Ambiente adotado (sem infraestrutura nova):**

| Camada | Ferramenta (já no projeto) | Isolado? | Cobre |
|---|---|---|---|
| Regras do banco | PGlite com todas as migrations (`supabase/tests/*.test.ts`; cenários QA em `evidencias/auditoria-completa/qa-auditoria.test.ts.txt`) | **Sim**, em memória e descartado ao fim | Contas fictícias (inserção em `auth.users`), dono, gerente, barbeiros, clientes, reservas simultâneas, pagamentos, comissões, repasses, estornos, permissões e RLS, fila de WhatsApp e respostas SIM/NÃO sem enviar nada (`fila-whatsapp`, `resposta-whatsapp`) |
| Telas | Playwright com a rede do Supabase simulada (`evidencias/execucao/todas-as-paginas.e2e.mjs.txt`, `despesas.e2e.mjs.txt`) | **Sim**, nada sai da máquina | Fluxos de tela por papel, sem login real |
| Produção (só conferência e smoke test) | CLI `db query --read-only` / integração do Supabase e Chrome | **Não** | Leitura de estado; testes de tela só com a barbearia de teste do usuário (TICO) e o cliente de teste dele, cancelando tudo depois |

- **Como iniciar:** `npx vitest run supabase/tests/<arquivo>.test.ts`. Para um cenário novo, copiar o `AMBIENTE` e o `beforeAll` de `supabase/tests/assinatura-sem-cobranca.test.ts`.
- **Como limpar:** nada a limpar; cada execução cria e descarta o próprio banco.

**Limites que continuam (sem Docker):**
- Login real com contas fictícias em várias sessões e e-mail local: o agente não digita senha em produção.
- Envio real de WhatsApp para destinatário autorizado: só na TICO, com o número de teste do usuário.
- Se esses testes forem necessários na Etapa 5, a única saída isolada é Docker/OrbStack com `supabase start`, que inclui o Mailpit.

## Limpeza da auditoria anterior (Tarefa 5)

- **Conferência só de leitura (2026-11-26):** feita pelo app, com a sessão do dono e o RLS, contando por `barbershop_id`.
  - Identificador exato: `86e0ec16-8607-4479-a712-1e35551faf68` (`qa-audit-principal`, "QA_AUDIT Barbearia Principal").
  - Contagens: memberships 1 (o dono); services, professionals, bookings, payments, refunds, commissions, commission_rules, payouts, expenses, financial_ledger, media_objects, outbox_events e working_hours, todos 0.
  - Sem dados reais e sem histórico financeiro.
- **`supabase/aplicar/qa-audit-limpeza.sql`** reescrito:
  - apaga só pelo **id exato**, conferindo também slug e nome;
  - uma trava aborta se houver qualquer linha em bookings, payments, commissions, payouts, expenses, financial_ledger, outbox_events ou media_objects;
  - conferência depois;
  - tudo numa transação.
- **Teste do SQL (PGlite, todas as migrations):**
  1. sem a barbearia: aborta;
  2. com uma despesa ligada: aborta ("registros em: expenses");
  3. só a QA: apaga só ela, a conferência dá 0/0/0/0 e a outra barbearia fica intacta.
- **Status:** CONCLUÍDA EM PRODUÇÃO (2026-11-26, autorizada): barbearia, assinatura, vínculo e endereço removidos; o registro de auditoria da criação saiu em cascata; 0 linhas restantes; TICO e conta do dono intactas.
- **Resíduos da auditoria anterior que ficam por desenho** (não apagar): na TICO, dois lançamentos compensatórios de R$ 10,00 (`custo`/`custo_revertido`) no `financial_ledger` e duas linhas em `expense_events`.

## Regressão da Etapa 1

| Verificação | Resultado |
|---|---|
| `npx tsc -b` | 0 erros |
| `npx eslint .` | 0 erros; 26 avisos já existentes, nenhum nos arquivos alterados |
| `npx vitest run` | **107 arquivos, 1333/1333** (antes: 105 / 1320); saída em `evidencias/auditoria-completa/vitest-etapa1.txt` |
| `npm run build` | ok |
