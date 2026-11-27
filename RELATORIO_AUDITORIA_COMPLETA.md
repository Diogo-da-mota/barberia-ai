# Relatório de auditoria completa — Barberia AI (Ordem)

Data: 2026-11-26 · Prefixo dos dados de teste: `QA_AUDIT` · Nenhuma correção de código foi feita.

**Ambientes usados**
- **Navegador real (Chrome, com o usuário acompanhando):** produção `barberia-ai.vercel.app` e o servidor local `localhost:5173`. O localhost roda o código atual e usa o **mesmo banco de produção**.
- **Banco local PGlite:** todas as migrations até a 0056 (o que está em produção), para os cenários de dinheiro, concorrência e permissões.
- **Evidências:**
  - `evidencias/auditoria-completa/vitest-baseline.txt`: suíte existente, 105 arquivos, **1320/1320 testes passando**.
  - `evidencias/auditoria-completa/qa-auditoria-banco.txt`: saída dos cenários QA, **16/16**.
  - `evidencias/auditoria-completa/qa-auditoria.test.ts.txt`: o roteiro desses cenários.

**Limites da auditoria (honestos)**
1. **Não pude digitar senha nem chave de API.** É regra de segurança do agente, e as senhas iriam para o Supabase de produção. Por isso as contas fake (dono, barbeiros e clientes com conta própria) **não foram criadas**: o formulário ficou preenchido, mas a senha não foi digitada. Os papéis barbeiro e cliente foram provados no banco local, não na tela.
2. O CLI do Supabase perdeu o acesso de leitura ao banco remoto (HTTP 403). Por isso não houve conferência direta das tabelas de produção. Os números foram conferidos pela tela e pelo PGlite.
3. **A barbearia com WhatsApp (TICO) está com o teste grátis vencido desde 20/11.** O banco recusa qualquer reserva nova (achado F02). Com isso ficaram bloqueados na tela:
   - o fluxo completo de reserva;
   - o WhatsApp com o número de teste do usuário (SIM/NÃO);
   - concluir, pagar e comissão;
   - a sincronização causada por reserva.
4. A barbearia `QA_AUDIT` foi criada, mas o painel não consegue abri-la (achado F03).

---

## A. Resumo executivo

| Indicador | Valor |
|---|---|
| Rotas identificadas (com subabas no caminho) | 37 |
| Rotas abertas e verificadas no navegador | 18 (49%) |
| Funcionalidades identificadas | 52 |
| Funcionalidades exercitadas (tela ou banco) | 27 (52%) |
| Testes executados nesta auditoria | **48** (32 no navegador + 16 no banco local), além dos 1320 automáticos já existentes |
| Aprovados | **34** |
| Reprovados | **9** |
| Parcialmente funcionais | 2 |
| Bloqueados | 2 |
| Não implementados | 1 |
| Percentual de aprovação (aprovados ÷ executados) | **70,8%** |
| Achados | 2 P0 · 6 P1 · 5 P2 · 6 P3 |

**Avaliação geral**

O **núcleo do banco é confiável**. Ficou provado no PGlite, com as migrations reais:
- dois clientes no mesmo horário: só um grava, inclusive com chamadas simultâneas;
- duração maior sobreposta: recusada;
- cancelar libera o horário;
- isolamento entre barbearias, entre clientes e entre barbeiros: ok;
- pagamento duplicado e pagamento acima do preço: recusados;
- repasse idempotente;
- comissão congelada no histórico: mudar o preço ou a regra não altera o passado;
- cenário de referência (3 × R$ 50,00 a 40%): **R$ 60,00 de comissão e R$ 90,00 para a barbearia**, exato.

A **operação real está quebrada em dois pontos críticos**:
- **F01:** o login com Google em produção volta para `localhost`.
- **F02:** toda barbearia para de aceitar reservas 14 dias depois de criada, e não existe cobrança para regularizar.

Há ainda:
- **Cache sem sincronização entre sessões** (F05, provado): dados velhos por até 5 minutos.
- **Invalidação incompleta** depois das ações da Agenda (F06).
- **Dois números diferentes para a receita do mês** na mesma tela do Financeiro (F04).

---

## B. Problemas encontrados

### P0 — Crítico

**F01 — Login com Google em produção volta para `localhost:5173`**
- **Evidência:** no navegador, em `https://barberia-ai.vercel.app/painel/entrar` › *Continuar com Google* › escolher a conta, o retorno vai para `http://localhost:5173/?code=…`, e não para `/auth/callback?area=painel`. O login não conclui. O pedido enviado ao Google tinha `redirect_to=https://barberia-ai.vercel.app/auth/callback?area=painel`.
- **Reprodução:** qualquer visitante, em qualquer área (painel ou cliente), em produção.
- **Impacto:** nenhum dono, barbeiro ou cliente consegue entrar com Google no site publicado. Sobra só e-mail e senha.
- **Causa provável:** no Supabase Auth › URL Configuration, o *Site URL* está como `http://localhost:5173` e `https://barberia-ai.vercel.app/auth/callback**` não está em *Redirect URLs*. O Supabase recusa o `redirect_to` e cai no Site URL.
- **Solução:** só configuração. Site URL = `https://barberia-ai.vercel.app`; incluir `https://barberia-ai.vercel.app/auth/callback**` em Redirect URLs e manter o localhost para desenvolvimento. Os e-mails de cadastro e de nova senha usam `{{ .RedirectTo }}` e têm a mesma dependência.

**F02 — O teste grátis de 14 dias vence e bloqueia todas as reservas, sem caminho de regularização**
- **Evidência na tela:** Mais › Plano mostra *"Teste até Sex, 20 · A assinatura está inativa: novas reservas pela página pública estão bloqueadas · A cobrança online ainda não está disponível"*.
- **Evidência ponta a ponta:** na página pública da TICO, o cliente escolheu serviço, profissional, dia, 17:30, preencheu os dados e clicou em *Confirmar reserva*. Resposta: *"A assinatura desta barbearia está inativa. Regularize para voltar a usar este recurso."*
- **Evidência no banco:** QA-DB-14 reproduz o bloqueio.
- **Impacto:** toda barbearia criada há mais de 14 dias (e todas as existentes desde a 0008) deixa de receber reservas públicas e manuais e de ativar profissionais. O dono não tem como pagar.
- **Causa:** `private.start_subscription` grava `trial_ate = now() + 14 dias`. O gatilho `enforce_booking_subscription` (`0008_planos.sql:136-150`) recusa a reserva quando `subscription_allows` é falso. A cobrança (F11-02) nunca foi liberada.
- **Solução mais simples:** decisão de negócio, enquanto não houver cobrança:
  - passar as assinaturas para `ativa`; ou
  - fazer `subscription_allows` aceitar `trial` vencido enquanto o plano não tiver cobrança.
  - Em qualquer caso, avisar o dono no Início antes de vencer.
  - É uma migration de uma linha; não precisa reconstruir nada.

### P1 — Alto

**F03 — Dono com duas barbearias não consegue gerenciar a segunda**
- **Evidência:** criei `QA_AUDIT Barbearia Principal` em `/barbearias/nova` (aparece em *Suas barbearias* no Início). O cabeçalho continua na TICO, e o chip não abre seletor nenhum.
- **Causa:**
  - `useActiveBarbershop.ts:39` usa `staff[0]`;
  - `fetchMyBarbershops` (`src/features/home/api.ts:16-34`) **não tem `order by`**, então a barbearia "ativa" depende da ordem física das linhas e pode mudar sozinha;
  - não existe troca de barbearia.
- **Impacto:** a segunda barbearia fica sem gestão (serviços, equipe, agenda). Com várias barbearias, a ativa pode trocar sem aviso.
- **Solução:**
  - ordenar a consulta (ex.: por `criado_em`);
  - guardar a barbearia escolhida (ex.: `localStorage`) e oferecer a troca no chip do cabeçalho;
  - ou, se a regra for "uma barbearia por dono", esconder `/barbearias/nova` de quem já tem uma (hoje a rota aceita).

**F04 — Financeiro › Resumo mostra dois valores de receita no mesmo mês**
- **Evidência:** em novembro, *Receita (recebido)* = **R$ 100,00**. *Evolução da receita* mostra zero em todos os dias, *Origem da receita* = **"R$ 0,00 — Nenhum pagamento confirmado neste mês"**, *Serviço de maior receita* = "Sem pagamentos confirmados", e *Últimas movimentações* não lista os R$ 100.
- **Causa:** o card vem de `finance_report`, que soma `financial_ledger` com `tipo in ('pagamento','estorno')` pela data do lançamento (`0029_despesas.sql`). O gráfico, a origem e as movimentações vêm de `payments` filtrado por `confirmado_em` (`SummaryTab.tsx:52-66`, `api.ts:278-284`). Hipótese provável: um pagamento antigo (antes da confirmação obrigatória) tem lançamento no razão mas `confirmado_em` nulo, ou foi confirmado em outro mês.
- **Impacto:** o dono não sabe quanto recebeu, e os relatórios não batem com as movimentações.
- **Solução:** uma única fonte para os números de caixa do Resumo (o razão, ou `payments` confirmados, nos dois lugares). Antes, conferir no banco:
  ```sql
  select p.id, p.valor_centavos, p.criado_em, p.confirmado_em
  from payments p
  where p.barbershop_id = (select id from barbershops where slug = 'babearia-do-tico');
  ```

**F05 — Uma sessão não vê o que a outra mudou (sem Realtime; cache de 5 min)**
- **Evidência no navegador, com tempo controlado:**
  - Aba 1 recarregada mostrava *Custos* = R$ 1.510,00.
  - Na aba 2, reverti o pagamento da despesa `QA_AUDIT` (R$ 10,00).
  - Voltei à aba 1 e cliquei para dar foco: continuou **R$ 1.510,00**.
  - Ao recarregar, mostrou **R$ 1.500,00**.
  - Na mesma aba, a mudança aparece na hora (aprovado).
- **Causa:**
  - `src/app/providers.tsx:14` define `staleTime: 5 min`;
  - não há `refetchInterval` (exceto o QR do WhatsApp) nem nenhum canal Supabase Realtime (`postgres_changes`) no código;
  - o `refetchOnWindowFocus` só roda depois de 5 minutos.
- **Impacto:** é exatamente a queixa de "abas que ficam com informação antiga".
  - Reserva feita pelo cliente não aparece na Agenda, no Início nem nos indicadores do dono por até 5 minutos.
  - Um barbeiro e o dono com o painel aberto veem estados diferentes.
- **Solução:** Realtime numa tabela só (`bookings`, filtrada pela barbearia) invalidando `shop-bookings`, `home-bookings`, `slots`, `customer-bookings` e `outbox`. Alternativa mais simples: `refetchInterval` de 30–60 s na Agenda e no Início.

**F06 — Ações da Agenda deixam outras telas desatualizadas na mesma aba**
- **Evidência (código):** `Agenda.tsx:72-76`. Concluir, marcar falta, cancelar, criar reserva manual e criar ou tirar bloqueio só invalidam `shop-bookings`, `blocks` e `slots`.
  - `home-bookings`, `customer-bookings`, `analytics*` e `service-sales` **nunca são invalidados** em lugar nenhum.
  - `completed-bookings` (lista de Financeiro › Pagamentos), `finance-report` e `commissions` não são invalidados pela Agenda.
- **Impacto:** depois de concluir um atendimento, Financeiro › Pagamentos pode não mostrar o atendimento para registrar o pagamento, e o Início e as Análises ficam com números antigos por até 5 minutos.
- **Status:** a reprodução na tela ficou **bloqueada** pela F02 (não há como criar reserva na TICO).
- **Solução:** na `refresh` da Agenda, invalidar também `["home-bookings"]`, `["customer-bookings", shopId]`, `["completed-bookings", shopId]`, `["finance-report", shopId]`, `["commissions", shopId]`, `["analytics"]` e `["service-sales", shopId]`. É uma lista, sem nova abstração. O mesmo vale para `RescheduleDialog` e para a reserva pública (`PublicShop.tsx:184-189`).

**F07 — Lara não responde, e o card diz "OpenAI conectada"**
- **Evidência:** a pergunta *"Quantos agendamentos temos hoje e qual foi o faturamento recebido neste mês?"* recebeu *"O provedor recusou a chave salva. Troque a chave em Configurações › Assistente."* O card ao lado continua: *"OpenAI conectada · chave terminada em ••••nakA · desde 15/11/2026"*.
- **Causa:** `_shared/assistant.ts:163` transforma 401/403 do provedor em `key_rejected`. O OpenAI também devolve 403 quando a conta não tem acesso ao modelo (`gpt-6-astra`), então pode ser chave revogada ou modelo não liberado. O card não reavalia a chave depois de salva.
- **Impacto:** a assistente fica inutilizável e o estado mostrado está errado.
- **Solução:** reenviar ou trocar a chave em Configurações (é preciso uma pessoa; o agente não digita chave). Guardar o último erro do provedor e mostrar "chave recusada" no card.

**F08 — O cliente vê horários livres numa barbearia que não pode aceitar reserva, e a mensagem é escrita para o dono**
- **Evidência:**
  - QA-DB-14: `get_availability` oferece horários com a assinatura vencida.
  - Na tela da TICO, 12 horários livres; o erro só aparece no fim, com o texto *"Regularize para voltar a usar este recurso"*.
- **Solução:**
  - `get_public_shop` devolver se a barbearia aceita reservas, e a página mostrar "Agendamento indisponível no momento";
  - trocar a mensagem de `subscription_inactive` na reserva pública (`booking/domain.ts:209`).

### P2 — Médio

**F09 — Comissão sai de atendimento concluído e NÃO pago, e entra no repasse**
- **Evidência:** QA-DB-04 (comissão de R$ 20,00 sem pagamento) e QA-DB-10 (repasse de R$ 166,66 inclui esse atendimento).
- **Como funciona hoje:**
  - a base é o preço da reserva (`bookings.preco_centavos`), não o valor recebido, então desconto ou pagamento menor não reduz a comissão;
  - só o estorno **total** cancela a comissão; o parcial mantém a comissão inteira (QA-DB-11).
- **Impacto:** o barbeiro pode receber comissão de serviço que a barbearia não recebeu.
- **Solução:** decisão de negócio. Se não for desejado, `create_payout` liquida só comissões de reservas com pagamento confirmado igual ao preço.

**F10 — Regra do plano aplicada de forma desigual**
- Com a assinatura vencida, criar profissional falha (`subscription_inactive`), mas criar serviço passa.
- O aviso só aparece depois de preencher o formulário inteiro.

**F11 — Central de mensagens: lista vazia com respostas registradas**
- *Todas (0)* e *Enviadas 0*, mas *Respostas recebidas* lista 9 respostas de 16/11 (presença, "não posso ir", reagendar).
- A consulta não tem filtro de data (`messaging/api.ts:51-54`), então os avisos foram apagados ou estão escondidos pelo RLS.
- **A confirmar no banco:** `select count(*) from outbox_events where barbershop_id = …`.

**F12 — Avisos de cancelamento, reagendamento e conclusão não saem pelo WhatsApp**
- A própria tela de Notificações diz *"Ainda não sai pelo WhatsApp"*. Hoje só saem confirmação, lembrete e retorno.

**F13 — Arredondamento por atendimento**
- 40% de R$ 33,33 = R$ 13,33 por atendimento (QA-DB-08). Em 3 atendimentos dá R$ 39,99, contra R$ 40,00 se o cálculo fosse sobre o total.
- O comportamento é correto e consistente (meio centavo para cima, `freeze_commission`). Registrado para não ser confundido com erro.

### P3 — Baixo

- **F14:** no pop-up *Novo serviço*, os avisos de campo continuam depois de corrigidos ("Informe o nome do serviço" com o nome já preenchido). Em Despesas eles somem.
- **F15:** no celular, o botão flutuante da Lara fica por cima dos cards (Financeiro › Despesas).
- **F16:** a página pública de barbearia sem serviços (`/qa-audit-principal`) mostra só *Contato*, sem dizer que ainda não há serviços.
- **F17:** produção (Vercel) está atrás do código local: landing "Barberia AI" antiga contra a landing "Ordem" local, que não foi publicada.
- **F18:** o WhatsApp conectado aparece como "+55 64 9329-6649", sem o nono dígito, como o WhatsApp informa.
- **F19:** no cadastro, o campo WhatsApp aceita só dígitos e não mostra a máscara `+55 00 00000-0000` durante a digitação.

---

## C. Matriz de sincronização

Legenda:
- ✅ atualiza na hora.
- ⏳ fica com dado antigo até 5 min (ou até recarregar).
- 🔒 a reprodução na tela ficou bloqueada pela F02; o status vem do código.

Fontes: listas de `invalidateQueries` no código e o teste F05 no navegador.

| Operação (onde nasce) | Agenda | Início | Clientes | Fin. Resumo | Fin. Pagamentos | Comissões | Análises | Serviços (vendas) | Disponibilidade pública | Mensagens | Outra aba/sessão |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Cliente reserva (`PublicShop`) | ⏳🔒 | ⏳🔒 | ⏳🔒 | — | — | — | ⏳🔒 | — | ✅ (`slots` com `staleTime 0`) | ⏳🔒 | ⏳ (F05) |
| Concluir / falta (Agenda) | ✅ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ⏳ | ✅ | — | ⏳ |
| Cancelar (Agenda) | ✅ | ⏳ | ⏳ | ⏳ (previsto) | — | — | ⏳ | — | ✅ | ⏳ | ⏳ |
| Reserva manual (Agenda) | ✅ | ⏳ | ⏳ | ⏳ (previsto) | — | — | ⏳ | — | ✅ | ⏳ | ⏳ |
| Reagendar (`RescheduleDialog`) | ✅ | ⏳ | ⏳ | — | — | — | ⏳ | — | ✅ | ⏳ | ⏳ |
| Pagamento registrar / confirmar / estornar (Fin. › Pagamentos) | — | ⏳ | ⏳ | ✅ | ✅ | ✅ | ⏳ | ⏳ | — | ⏳ | ⏳ |
| Pagamento / cancelar pela Central de mensagens | ⏳ | ⏳ | ⏳ | ✅ (card) / ⏳ (gráfico) | ✅ | ⏳ | ⏳ | ⏳ | ✅ | ✅ | ⏳ |
| Despesa criar / pagar / reverter / excluir | — | — | — | ✅ **provado** | — | — | — | — | — | — | ⏳ **provado** |
| Repasse | — | — | — | ✅ | — | ✅ | — | — | — | — | ⏳ |
| Serviço criar / editar / excluir | — | — | — | — | — | — | — | ✅ | ✅ (outra aba abre sem cache) | — | ⏳ |
| Profissional / horários | ✅ | — | — | — | — | — | — | — | ✅ | — | ⏳ |

**Causa raiz única para quase tudo:**
- não há canal de atualização entre sessões;
- cada ação invalida só a própria tela;
- as chaves `home-bookings`, `customer-bookings`, `analytics*` e `service-sales` nunca são invalidadas.

**Correção mínima (sem refazer módulo):**
- uma lista de prefixos invalidados depois de toda ação que mexe em reserva ou pagamento;
- Realtime ou `refetchInterval` em Agenda e Início.

---

## D. Auditoria financeira

**Modalidades de remuneração que existem** (`0005_financeiro.sql`, `commission_rules`):

| Modalidade | Existe? | Observação |
|---|---|---|
| Comissão percentual | **Sim** | Em pontos-base (4000 = 40%), arredondada por atendimento |
| Comissão de valor fixo | **Sim** | Em centavos, limitada ao preço do serviço |
| Escopo por barbearia / profissional / serviço | **Sim** | Vale a regra mais específica (profissional + serviço > profissional > serviço > barbearia) |
| Salário fixo, por atendimento sem regra, modelo misto | **Não** | — |
| Comissão sobre produtos, estoque, vendas de produto | **Não** | Não há tabela de produtos |

**Quando nasce, base, congelamento**
- **Quando nasce:** quando a reserva vira `concluido` (`set_booking_status` → `freeze_commission`).
- **Base de cálculo:** `bookings.preco_centavos`, o preço gravado no momento da reserva.
- **Congelamento:** a comissão fica gravada com regra e valor (`commissions`), e cada movimento vai para o razão.

**Cenários (PGlite, migrations reais)**

| ID | Cenário | Esperado | Encontrado | Status |
|---|---|---|---|---|
| QA-DB-01 | 40% × 3 atendimentos de R$ 50, pagos e confirmados | comissões 3 × R$ 20 = **R$ 60**; recebido **R$ 150**; restante **R$ 90** | `[2000, 2000, 2000]`; `recebido_centavos 15000`; `comissoes_provisionadas 6000`; diferença 9000 | APROVADO |
| QA-DB-02 | Pagamento "a confirmar" | não soma em Recebido até confirmar | igual; soma só depois de `confirm_payment` | APROVADO |
| QA-DB-03 | Pagamento duplicado / acima do preço | mesma chave = mesmo pagamento; excedente recusado | mesmo id; `overpayment` | APROVADO |
| QA-DB-04 | Concluído sem pagamento | (regra do sistema) | gera comissão de R$ 20 | APROVADO (ver F09) |
| QA-DB-05 | Reserva cancelada | sem comissão; não aceita pagamento | sem comissão; `booking_not_payable` | APROVADO |
| QA-DB-06/07 | Preço do serviço muda para R$ 90 e a regra para 50% depois | histórico não muda | base 5000 e comissão 2000 mantidas | APROVADO |
| QA-DB-08 | 40% de R$ 33,33 | R$ 13,33 | 1333 por atendimento | APROVADO (ver F13) |
| QA-DB-09 | Fixo R$ 15; fixo R$ 99,99 num serviço de R$ 33,33 | 1500; limitado a 3333 | 1500; 3333 | APROVADO |
| QA-DB-10 | Repasse | liquida tudo; mesma chave não duplica; sem pendência recusa | igual; inclui o atendimento não pago (R$ 166,66) | APROVADO (ver F09) |
| QA-DB-11 | Estorno | depois do repasse recusa; parcial mantém; total cancela | `commission_settled`; `provisionada`; `cancelada` | APROVADO |

**Na tela (produção, TICO, novembro)**
- Receita R$ 100,00, Previsto R$ 100,00, Custos R$ 1.500,00, Resultado −R$ 1.400,00 (o cálculo dos cards fecha).
- O gráfico, a origem e as movimentações mostram R$ 0,00 de receita (**F04**).
- Despesas: Total do mês R$ 2.689,80 (9 contas); com a despesa `QA_AUDIT` foi a R$ 2.699,80 (10) e voltou a R$ 2.689,80 depois de reverter e excluir. As contas fecham.
- O cenário de referência na tela (agenda → concluir → pagar → comissões → área do barbeiro) ficou **BLOQUEADO** pela F02.

---

## E. Funcionalidades incompletas ou parciais

| Funcionalidade | Situação |
|---|---|
| Cobrança / assinatura | **Não implementada**, e o vencimento do teste bloqueia o uso (F02) |
| Gestão de mais de uma barbearia pelo mesmo dono | Parcial: cria, mas não gerencia (F03) |
| Avisos de cancelamento, reagendamento e conclusão por WhatsApp | Não implementado (F12) |
| Canal de e-mail para clientes | Não implementado (a tela diz "Indisponível") |
| Avisos ao proprietário | Não implementado (CLAUDE.md) |
| Google Calendar | Função `google-calendar-oauth` não publicada |
| WhatsApp Cloud API (`whatsapp-webhook`) | Não publicada; só a Evolution funciona |
| Lara | Implementada, mas inoperante com a chave atual (F07) |
| Categorias de serviço (Cabelo, Barba, Estética) | Não existem no banco (dependem de migration) |
| Produtos, estoque, comissão sobre produto | Não existem |
| Salário fixo, modelo misto de remuneração | Não existem |
| Saída da barbearia / exclusão da equipe (0057) | Preparada, **não aplicada** |
| Sincronização em tempo real | Não existe (F05) |

---

## F. Plano de correção (por prioridade e dependência)

1. **F01:** configurar Site URL e Redirect URLs no Supabase. É só configuração, cerca de 5 min, e destrava o login em produção.
2. **F02:** decidir a regra do teste grátis sem cobrança (assinatura `ativa` ou `subscription_allows` tolerante) e aplicar em uma migration curta. Isso destrava reservas, WhatsApp, financeiro e a re-auditoria da tela.
3. **F08:** `get_public_shop` informar se aceita reservas, e a página pública mostrar indisponibilidade. Mensagem própria para o cliente. Depende da decisão do item 2.
4. **F06:** completar a lista de invalidação em `Agenda.tsx`, `RescheduleDialog.tsx`, `PublicShop.tsx` e `MessageBookingDialog.tsx` (somente arrays de chaves).
5. **F05:** Realtime em `bookings` (um canal por barbearia, no `Shell`) que invalida as chaves de reserva, ou `refetchInterval` em Agenda e Início.
6. **F04:** escolher uma única fonte para a receita do Resumo e conferir o lançamento de R$ 100 com a consulta da seção B.
7. **F03:** `order by` em `fetchMyBarbershops`, mais o seletor de barbearia no chip do cabeçalho (ou bloquear `/barbearias/nova` para quem já é dono).
8. **F07:** trocar a chave da Lara e mostrar no card o último erro do provedor.
9. **F09/F13:** decisão de negócio sobre comissão de atendimento não pago e estorno parcial.
10. P2 e P3 restantes (F10, F11, F12, F14–F19).

**Depois dos itens 1 e 2:** repetir as partes BLOQUEADAS desta auditoria:
- fluxo de reserva e WhatsApp com o número de teste do usuário;
- concorrência real entre dois navegadores;
- papel barbeiro na tela.

O roteiro dos cenários está pronto em `evidencias/auditoria-completa/qa-auditoria.test.ts.txt`.

---

## G. Confirmação da limpeza

| Dado criado | Onde | Situação |
|---|---|---|
| Serviço `QA_AUDIT Corte` (R$ 50,00 / 30 min) | TICO | **Excluído** pela tela; a lista voltou a 3 serviços |
| Serviço `QA_AUDIT Barba` (R$ 33,33 / 45 min) | TICO | **Excluído** pela tela |
| Despesa `QA_AUDIT despesa sincronizacao` (R$ 10,00, paga) | TICO | Pagamento **revertido** e conta **excluída**; Total do mês voltou a R$ 2.689,80 (9 contas) |
| Barbearia `QA_AUDIT Barbearia Principal` (`/qa-audit-principal`) | produção | **PERMANECE.** Não há exclusão pela tela e o agente não grava em produção. Arquivo pronto, com conferência antes e depois: `supabase/aplicar/qa-audit-limpeza.sql`. Rodar com `! supabase db query --remote=hbkbdqctelembzqiptpi --yes -f supabase/aplicar/qa-audit-limpeza.sql` |
| Profissional `QA_AUDIT Barbeiro A` | — | Não foi gravado (recusado pela F02) |
| Conta fake `QA_AUDIT Dono` | — | Não foi criada (a senha não foi digitada) |
| Reservas, pagamentos, comissões, mensagens WhatsApp | — | **Nenhum** gravado ou enviado; a tentativa de reserva foi recusada pelo banco |
| Dados do PGlite | memória local | Descartados ao fim de cada execução |
| Teste `qa-auditoria.test.ts` | repo | Saiu de `supabase/tests` e virou evidência `.txt`; a suíte do projeto ficou como estava |

**Resíduos por desenho do sistema** (não devem ser apagados):
- Dois lançamentos compensatórios no razão da TICO: `custo` +R$ 10,00 e `custo_revertido` −R$ 10,00, com saldo zero.
- Duas linhas de histórico em `expense_events` (pagamento e reversão), que são só de inserção e sem FK para sobreviver à exclusão.

**Sessões:** a sessão do painel local foi encerrada uma vez e reaberta com a mesma conta Google; ficou como estava.

---

## H. Cobertura da auditoria

Status: ✔ testado · ✖ reprovado · ◐ parcial · ⛔ bloqueado (motivo) · ○ não testado (motivo).

### Rotas públicas (16)

| Rota | Status | Observação |
|---|---|---|
| `/` landing | ✔ | Produção (antiga) e local (nova) carregam |
| `/painel/entrar` | ✔ / ✖ | Google em produção falha (F01); no local ok |
| `/painel/criar-conta` | ⛔ | Senha não digitada |
| `/painel/recuperar` | ○ | Exige e-mail recebido; SMTP limitado |
| `/auth/callback` | ◐ | Ok no local; falha em produção (F01) |
| `/:slug` (TICO, `qa-audit-principal`, produção) | ✔ | Sem erros no console; mobile sem rolagem lateral |
| `/:slug/servicos`, `/profissionais`, `/galeria`, `/contato` | ○ | Prioridade menor; mesmo componente do `/:slug` |
| `/:slug/entrar`, `/criar-conta`, `/recuperar` | ○ | Sessão de cliente já aberta; senha |
| `/:slug/minhas-reservas` | ○ | Sem reserva nova possível (F02) |
| `/convite` | ⛔ | Exige segunda conta |
| `/acesso` | ○ | — |

### Rotas privadas (21)

| Rota | Status | Observação |
|---|---|---|
| `/dashboard` | ✔ | Indicadores coerentes com a agenda vazia |
| `/agendamentos` | ✔ (vazio) / ⛔ | Concluir, cancelar, reserva manual e bloqueio bloqueados pela F02 |
| `/clientes` | ✔ | Contagens conferidas (0 concluídas, 3 canceladas por cliente) |
| `/servicos` | ✔ | Criar, validar, excluir; MoneyInput certo |
| `/equipe` | ◐ | Criar profissional recusado (F02/F10) |
| `/horarios` | ○ | Só redireciona |
| `/financeiro` | ✖ | F04 |
| `/financeiro/pagamentos` | ✔ | Vazio coerente |
| `/financeiro/comissoes`, `/repasses` | ○ | Sem atendimentos; regra provada no banco |
| `/financeiro/despesas` | ✔ | Criar já paga, reverter, excluir |
| `/analises` | ○ | Sem dados novos possíveis |
| `/mensagens` | ◐ | F11 |
| `/mensagens/notificacoes` | ✔ | Estado do WhatsApp; F12 |
| `/site`, `/site/fotos` | ○ | Não alterar a vitrine real da TICO |
| `/configuracoes` | ✖ / ⛔ | F07 |
| `/mais` | ✔ | Plano e estado do teste (F02) |
| `/mais/documentos` | ○ | — |
| `/minhas-reservas` (global) | ○ | — |
| `/barbearias/nova` | ✔ / ✖ | Endereço reservado recusado e duplo clique ok; gestão da 2ª barbearia falha (F03) |

### Funcionalidades e regras (banco local)

| Funcionalidade | Status | Teste |
|---|---|---|
| Concorrência de reserva (mesmo horário, chamadas simultâneas, duração sobreposta, outro barbeiro, cancelar libera) | ✔ | QA-DB-12, QA-DB-13 |
| Isolamento entre barbearias | ✔ | QA-DB-15 |
| Cliente vê só as próprias reservas | ✔ | QA-DB-16 |
| Barbeiro vê só as próprias comissões; não paga, não repassa, não lê o relatório | ✔ | QA-DB-17 |
| Financeiro e comissões | ✔ | QA-DB-01 a QA-DB-11 |
| Assinatura vencida | ✖ | QA-DB-14 |

### Responsividade

| Item | Status | Observação |
|---|---|---|
| Painel e página pública em largura de celular | ✔ | Sem rolagem lateral; layout fixo com só o `main` rolando; barra inferior Início/Agenda/Serviços/Equipe/Mais |
| Botão flutuante da Lara | ✖ | F15 |

### Bloqueados ou não testados

| Item | Status | Motivo |
|---|---|---|
| WhatsApp real com o número de teste do usuário (confirmação, lembrete, SIM/NÃO, reagendamento) | ⛔ | F02; nenhuma mensagem foi enviada |
| Papel barbeiro e papel cliente sem vínculo na tela | ⛔ | Contas fake dependem de senha |
| Sessão expirada | ○ | — |
| Recuperação de senha | ○ | — |
| Exclusão de conta | ○ | — |
| Google Agenda | ○ | Não publicado |
