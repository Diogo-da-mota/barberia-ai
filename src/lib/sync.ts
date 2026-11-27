import { useEffect } from "react"
import { useQueryClient, type QueryClient } from "@tanstack/react-query"
import { authClients } from "@/lib/supabase"
import type { AuthArea } from "@/lib/shopPaths"

/**
 * Consultas que mostram reservas, dinheiro ou mensagens, pelo 1º item da chave (os formatos variam:
 * `["home-bookings", userId, shopId]`, `["booking-payments", bookingId]`, `["my-bookings"]`…). Uma reserva, um pagamento
 * ou uma despesa mexem em várias delas ao mesmo tempo. Catálogo, site, planos e configurações ficam fora.
 */
export const OPERATIONAL_KEYS = new Set([
  "shop-bookings", "home-bookings", "customer-bookings", "completed-bookings", "slots", "blocks", "my-bookings",
  "finance-report", "payments", "payments-window", "refunds-window", "booking-payments", "commissions", "commission-totals", "rules", "payouts", "expenses",
  "analytics", "analytics-returns", "analytics-upcoming", "service-sales", "outbox", "outbox-summary", "inbound",
])

/** Marca as consultas operacionais como velhas: só as que estão na tela buscam de novo; as outras, quando abrirem. */
export const refreshOperational = (queryClient: QueryClient) =>
  queryClient.invalidateQueries({ predicate: (query) => OPERATIONAL_KEYS.has(String(query.queryKey[0])) })

/**
 * O que outra sessão (cliente, barbeiro, fila e respostas do WhatsApp) altera. O razão cobre estorno, comissão, repasse e
 * despesa paga. `realtime_signals` (0064) cobre o que não chegava: exclusão de despesa, bloqueio, regra de comissão e,
 * para o barbeiro, pagamento confirmado, estorno e repasse do próprio card (N1–N3).
 */
const SHOP_TABLES = ["bookings", "payments", "expenses", "financial_ledger", "outbox_events", "inbound_webhook_events", "realtime_signals"]

type SyncFilter = { column: "barbershop_id" | "customer_id"; value: string }

/**
 * Um canal Realtime por sessão: painel filtrado pela barbearia ativa; cliente, pelas próprias reservas. O RLS de cada
 * tabela decide quem recebe cada linha (o mesmo da API). Rajadas viram uma atualização; ao reconectar, atualiza uma vez
 * (o que mudou com o canal fora não chega como evento). Sai da tela, troca de barbearia ou sai da conta: o canal fecha.
 */
export function useRealtimeSync(area: AuthArea, filter: SyncFilter | null) {
  const queryClient = useQueryClient()
  const key = filter ? `${filter.column}=eq.${filter.value}` : null
  useEffect(() => {
    if (!key) return
    const client = authClients[area] // o mesmo cliente abre e fecha (o `supabase` do app troca de sessão com a rota)
    let timer: ReturnType<typeof setTimeout> | undefined
    let connected = false
    const refresh = () => {
      clearTimeout(timer)
      timer = setTimeout(() => void refreshOperational(queryClient), 300)
    }
    const channel = client.channel(`sync:${key}`)
    for (const table of key.startsWith("customer_id") ? ["bookings"] : SHOP_TABLES)
      channel.on("postgres_changes", { event: "*", schema: "public", table, filter: key }, refresh)
    channel.subscribe((status) => {
      if (status !== "SUBSCRIBED") return
      if (connected) refresh()
      connected = true
    })
    return () => {
      clearTimeout(timer)
      void client.removeChannel(channel)
    }
  }, [area, key, queryClient])
}
