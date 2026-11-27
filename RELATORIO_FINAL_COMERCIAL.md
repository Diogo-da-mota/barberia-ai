# Relatório final comercial — Ordem / Barberia AI

Data: 2026-11-27. Missão: finalizar o app existente para venda. Detalhes, evidências e comandos por etapa em
`PLANO_FINALIZACAO_COMERCIAL.md`; o piloto em `Docs/PILOTO_COMERCIAL.md`.

## Veredito

**Ainda não pronto para comercialização.** O produto funciona de ponta a ponta para piloto acompanhado, mas há
bloqueios essenciais:
1. **E-mail:** o SMTP padrão do Supabase só entrega à equipe do projeto. Cadastro por e-mail e recuperação de senha
   não chegam a clientes reais.
2. **Cobrança:** não existe ainda; aguarda a escolha do provedor (recomendado: Asaas).
3. **Vercel no plano Hobby:** pelos termos da Vercel, é só para uso não comercial. Cobrar clientes exige o plano Pro.
4. **Domínio próprio da Ordem:** necessário para o e-mail (SPF/DKIM/DMARC) e para a marca.

## 1. Funcionalidades concluídas nesta missão (local, testadas)
- **Avisos de cancelamento e de atendimento concluído pelo WhatsApp** (0066):
  - desligados por padrão e ligados por barbearia;
  - só sai o que acontecer depois da ativação; a fila cancela o resto (`aviso_desligado`), então nunca dispara aviso
    antigo;
  - chaves reais em Mensagens › Notificações.
- **Primeiros passos no Início** (gestão): mostra o que falta para a primeira reserva (serviço, profissional,
  horário) e some quando está pronto.
- **Mensagem clara** quando o SMTP recusa o destinatário (`email_address_not_authorized`).
- **Compartilhamento e busca:**
  - `og:image` absoluta (antes não aparecia no WhatsApp e no Facebook) e marcações `og:` e `twitter:` completas;
  - `robots.txt` que não bloqueia barbearias por prefixo.
- **Marca Ordem** no prompt da Lara e no evento do Google Agenda.
- Texto honesto na landing: "Registro de PIX…", porque o app não cobra online.
- Correções de tela:
  - o reagendamento aparecia como "ainda não sai pelo WhatsApp", mas já saía;
  - salvar horários não atualizava a ocupação do Início e das Análises.

## 2. Funcionalidades validadas
- **Produção, só leitura:**
  - Vercel sem nenhuma resposta ≥ 400 em 12 h;
  - 4 rotinas sem falha em 7 dias;
  - fila do WhatsApp vazia, sem nenhuma mensagem antiga aguardando;
  - n8n chamando a fila cerca de 28 mil vezes desde 03/11;
  - `evolution-webhook` v6 recebendo eventos reais, sem código para as tabelas inexistentes.
- **Lara:** configuração, ferramentas, controle de custo e modelo conferidos; a validação ao vivo depende da chave nova.
- **Jornada de entrada:** 12 passos conferidos no código; um obstáculo comprovado (horários) e corrigido.

## 3. Testes aprovados
**1408/1408 em 115 arquivos** (antes 1398). Os 10 novos:
- 5 da fila de avisos (PGlite);
- 3 do Início;
- 1 de autenticação;
- 1 de deriva da migration.

Também: tsc 0 erros, ESLint 0 erros (26 avisos antigos) e build ok. A reversão da 0066 foi testada em PGlite (remove
tudo e reaplicar funciona).

## 4. Erros encontrados e corrigidos
| Erro | Onde | Situação |
|---|---|---|
| "Reagendamento: ainda não sai pelo WhatsApp" (falso) | Mensagens › Notificações | corrigido (local) |
| Destinatário recusado pelo SMTP mostrava erro genérico | cadastro | corrigido (local) |
| `og:image` relativa: sem imagem ao compartilhar | `index.html` | corrigido (local) |
| Horários salvos não atualizavam a ocupação | Início e Análises | corrigido (local) |
| Barbearia nova sem nenhuma orientação de horários | Início | corrigido (local) |
| "Barberia AI" no prompt da Lara e no Google Agenda | funções | corrigido (local) |
| Doc dizia que o script configurava o SMTP | `Docs/PREPARACAO_COMERCIAL.md` | corrigido |
| 13 variáveis sem uso na Vercel, legíveis (tipo Config) | Vercel | remoção preparada, aguarda autorização |
| Relatório anterior listava 9 variáveis, eram 13 | documentação | corrigido |

## 5. Custos operacionais previstos (estimativas a confirmar na contratação)
| Serviço | Hoje | Para vender |
|---|---|---|
| Vercel | Hobby (grátis, não comercial) | **Pro: cerca de US$ 20 por membro por mês** |
| Supabase | conferir o plano no painel | recomendado Pro (cerca de US$ 25/mês: backups diários, sem pausa) |
| E-mail (Resend) | — | grátis até 100/dia; cerca de US$ 20/mês com 50 mil |
| Domínio `.com.br` | — | cerca de R$ 40/ano |
| AWS S3 + CloudFront (fotos) | em uso | centavos a poucos dólares por mês no volume do piloto |
| VPS Hostinger (n8n + Evolution) | em uso | custo atual da VPS |
| OpenAI (Lara) | chave recusada | cerca de US$ 0,05 por pergunta com `gpt-6-astra`; mais barato com `gpt-6.2-sol` ou `gpt-6.1-terra` |
| Cobrança (Asaas, se escolhido) | — | por transação: Pix/boleto cerca de R$ 1,99; cartão cerca de 2,99% + R$ 0,49 |

## 6. Serviços contratados × necessários
- **Em uso:** Vercel (Hobby), Supabase, AWS (S3/CloudFront), VPS Hostinger (n8n + Evolution), OpenAI (chave
  inválida), Telegram (alertas).
- **Necessários:** Vercel Pro, domínio, provedor de e-mail (Resend), provedor de cobrança (Asaas recomendado),
  chave válida da OpenAI e, se preferir, Supabase Pro.

## 7. Commits realizados (sem push)
`cabdd7a` chore(infra) · `ca93d85` docs(ai) · `7efe51d` feat(auth) · `723f04b` feat(whatsapp) · `c4b64ce`
docs(billing) · `a7f40e7` feat(branding) · `000d5c6` fix(onboarding) · `c9bca76` docs(piloto) · último: docs(release)
com este relatório.

## 8. Estado do GitHub
Branch `seguranca/auditoria-run-2`: o GitHub está em `b9cc398`, e a cópia local tem os commits acima à frente.
**Sem push nesta missão** (aguarda autorização). Um push nesta branch não gera prévia nem produção
(`git.deploymentEnabled`). A `main` não foi alterada.

## 9. Estado da Vercel
- Produção `barberia-dd2xkmqrc` (Ready), plano Hobby, ligada ao GitHub com produção = `main`.
- Nenhuma resposta ≥ 400 em 12 h; sem funções, integrações ou log drains.
- 13 variáveis sem uso aguardando remoção.

## 10. Estado do Supabase
- Migrations até 0065 aplicadas; **0066 só local**.
- Funções: `evolution-webhook` v6, `outbox-worker` v11 (ambas sem JWT), `assistant` v6, `ai-credentials` v5.
- Rotinas sem falha, fila vazia.
- Auth ainda com o SMTP padrão.
- 1 barbearia (TICO, em teste grátis).

## 11. Pendências que dependem do proprietário
1. Autorizar a remoção das 13 variáveis da Vercel; conferir a chave `S3_ACCESS_KEY_ID` no AWS IAM.
2. Gerar a chave nova da OpenAI e salvá-la em Configurações › Conexão de IA; decidir o modelo pelo custo.
3. Registrar o domínio, criar a conta na Resend, colar a chave no painel do Supabase (SMTP) e autorizar o DNS.
4. Autorizar a 0066 e a publicação do front e das funções; aprovar os textos de cancelamento e conclusão; indicar o
   número de teste autorizado; responder SIM/NÃO a um lembrete real.
5. Escolher o provedor de cobrança, criar a conta sandbox, definir preços, teste grátis e carência.
6. Autorizar a publicação da landing Ordem (depois do SMTP); decidir sobre a prévia por barbearia ao compartilhar e
   sobre a divisão do JavaScript.
7. Assinar o Vercel Pro (e, se quiser, o Supabase Pro) antes de cobrar.
8. Definir o canal e o prazo do suporte do piloto.
9. Autorizar o push da branch e, no fim, o merge na `main`.

## 12. Critérios de prontidão comercial
| Critério | Situação |
|---|---|
| Fluxos centrais (reserva, agenda, financeiro, comissões, WhatsApp básico) | ok (auditoria + 1408 testes) |
| E-mail de cadastro e recuperação para qualquer cliente | **falta SMTP próprio** |
| Cobrança da assinatura validada no servidor | **falta provedor** |
| Plano de hospedagem que permite uso comercial | **falta Vercel Pro** |
| Domínio e marca Ordem publicados | **falta domínio e autorização** |
| Lara respondendo | falta a chave |
| Avisos de cancelamento e conclusão | prontos, aguardam autorização |
| Observabilidade (alertas, logs, indicadores) | ok |

## 13. Plano de publicação
Descrito em `PLANO_FINALIZACAO_COMERCIAL.md` › Etapa 9:
1. variáveis;
2. domínio e SMTP;
3. 0066;
4. front, por cópia limpa;
5. funções (`outbox-worker` sem JWT);
6. push;
7. merge na `main`.

Depois de cada passo, conferir logs, rotinas, fila e a tela alterada.

## 14. Plano de reversão
- Front: promover `barberia-dd2xkmqrc`.
- 0066: `supabase/aplicar/reverter-0066.sql` (testada).
- Funções: republicar o commit anterior.
- Variáveis: recriar a partir da origem.
- `main`: `git revert` do merge.
