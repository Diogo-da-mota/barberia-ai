# Piloto comercial — Ordem (Etapa 10)

Processo simples para receber as primeiras barbearias, usando só o que o produto já tem. Itens marcados com
**[depende]** só valem depois da etapa indicada em `PLANO_FINALIZACAO_COMERCIAL.md`.

## 1. Cadastrar uma nova barbearia
1. O proprietário abre a landing e clica em **Criar conta**. Até existir SMTP próprio, oriente o **login com Google**:
   o e-mail de confirmação não chega a quem não é da equipe do projeto (Etapa 3).
2. Conta nova sem vínculo vê **Criar barbearia** (`/barbearias/nova`): nome e endereço da página (`/<endereço>`,
   no máximo 5 trocas).
3. A barbearia começa no **teste grátis**, sem bloqueio enquanto os planos não forem comerciais (0058).

## 2. Configurar o estabelecimento
- O cartão **Primeiros passos**, no Início, mostra o que falta: serviço, profissional e horários. Ele some quando os
  três estão prontos.
- **Mais › Dados da barbearia:** endereço (busca pelo CEP), WhatsApp e e-mail comercial.
- **Meu site:** modelo (5 opções), logo, capa, galeria e cores, com prévia em computador, tablet e celular.

## 3. Cadastrar profissionais
- **Equipe › Novo profissional:** nome, foto, serviços que atende e, na aba **Horários**, os dias e as horas.
  **Sem horário, a agenda não abre vagas.**
- Para o barbeiro entrar no sistema: **Gerar link do convite** (o gerente só convida barbeiro). O vínculo com o
  cartão é feito pelo e-mail confirmado.
- Comissões (opcional): Financeiro › Comissões › regras.

## 4. Conectar o WhatsApp
- **Mais › Integração WhatsApp** (ou Mensagens › Notificações) › **Conectar WhatsApp** › ler o QR com o celular da
  barbearia.
- Já saem: confirmação, lembrete (o cliente responde SIM ou NÃO), reagendamento e retorno do cliente (ligar).
- **[depende da 0066]** Cancelamento e atendimento concluído: ligar em Mensagens › Notificações.
- Só recebe quem aceitou os avisos ao reservar; há limite de 8 avisos por telefone em 24 h.

## 5. Receber reservas
- **Meu site › copiar link** e enviar aos clientes (bio do Instagram, WhatsApp).
- O cliente reserva em `/<endereço>` e confirma com a própria conta. A reserva aparece em **Agendamentos** na hora,
  sem recarregar.

## 6. Contratar o plano
- Hoje: teste grátis, sem cobrança.
- **[depende da Etapa 5]** Mais › Plano › Assinar / Regularizar pagamento (provedor a escolher; liberação só pelo
  webhook validado).

## 7. Suporte
- **A definir pelo proprietário:** canal oficial (sugestão: um WhatsApp só de suporte) e prazo de resposta. Nada foi
  publicado como canal de suporte.
- Ao receber um pedido: anotar barbearia, tela, horário e o que a pessoa esperava. Conferir pelo painel da própria
  barbearia (com permissão dela) ou com as consultas só de leitura abaixo; **nunca alterar dados de cliente sem
  pedido**.

## 8. Acompanhar problemas
- **Telegram:** alerta de segurança a cada hora (só avisa quando há problema) e resumo diário às 09:00 (0054/0055).
- **Central de mensagens:** falhas e bloqueios de cada aviso, com o motivo.
- **Vercel:** `vercel logs requests --since 12h --query 'httpStatus >= 400' --json --scope team_IhbKygppkChF5UCUc2XiFD0f`.
- **Supabase:** rotinas em `cron.job_run_details`. A fila e os indicadores estão na consulta abaixo.

## 9. Indicadores mínimos
Consulta pronta e testada (só leitura): `supabase db query --remote=hbkbdqctelembzqiptpi --read-only -f
Docs/indicadores-piloto.sql`.

| Indicador | Definição |
|---|---|
| Barbearias cadastradas | total de `barbershops` (e as novas no período) |
| Barbearias ativas | com reserva criada nos últimos 30 dias |
| Agendamentos realizados | reservas criadas no período |
| Atendimentos concluídos | reservas `concluido` com início no período |
| Cancelamentos e faltas | `cancelado` / `nao_compareceu` no período |
| Assinaturas ativas | `subscriptions` por estado (`trial`, `ativa`, …) |
| Falhas operacionais | avisos `falhou` em 7 dias + rotinas com falha em 7 dias |
| Retenção (30 dias) | % das barbearias ativas no mês anterior que seguem ativas |

Retrato em 2026-11-27: 1 barbearia (TICO, teste grátis), 7 reservas e 6 cancelamentos em 30 dias, 0 concluídos,
0 falhas de WhatsApp e 0 rotinas com falha.

**Ritual semanal do piloto:** rodar a consulta, ler o resumo do Telegram, olhar as falhas na Central de mensagens e
anotar os pedidos de suporte da semana.
