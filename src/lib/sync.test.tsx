/// <reference types="@testing-library/jest-dom/vitest" />

// F05/F06 (auditoria 2026-11-26): uma ação atualiza todas as telas que mostram reservas, dinheiro e mensagens, e
// outra sessão recebe a mudança por um único canal Realtime (filtrado pela barbearia ou pela conta do cliente).
import { renderHook } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type Handler = () => void
const fake = vi.hoisted(() => {
  const make = () => {
    const state = { bindings: [] as { table: string; filter: string; handler: () => void }[], onStatus: null as null | ((s: string) => void), name: "" }
    const channel = {
      state,
      on: vi.fn((_type: string, cfg: { table: string; filter: string }, handler: () => void) => { state.bindings.push({ table: cfg.table, filter: cfg.filter, handler }); return channel }),
      subscribe: vi.fn((cb: (s: string) => void) => { state.onStatus = cb; return channel }),
    }
    return channel
  }
  const client = () => {
    const c = { channels: [] as ReturnType<typeof make>[], channel: vi.fn((name: string) => { const ch = make(); ch.state.name = name; c.channels.push(ch); return ch }), removeChannel: vi.fn(async (ch: unknown) => { c.channels = c.channels.filter((x) => x !== ch) }) }
    return c
  }
  return { painel: client(), cliente: client() }
})
vi.mock("@/lib/supabase", () => ({ authClients: { painel: fake.painel, cliente: fake.cliente } }))

import { OPERATIONAL_KEYS, refreshOperational, useRealtimeSync } from "./sync"

let qc: QueryClient
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>
const stale = (key: unknown[]) => qc.getQueryState(key)?.isInvalidated

beforeEach(() => {
  qc = new QueryClient()
  for (const c of [fake.painel, fake.cliente]) { c.channels = []; c.channel.mockClear(); c.removeChannel.mockClear() }
})
afterEach(() => vi.useRealTimers())

describe("refreshOperational (F06: mesma sessão)", () => {
  it("atualiza todas as consultas de reservas, dinheiro e mensagens, em qualquer formato de chave", async () => {
    const operacionais = [["shop-bookings", "b1"], ["home-bookings", "u1", "b1"], ["customer-bookings", "b1"], ["completed-bookings", "b1"], ["slots", "b1", "s1", "2026-11-27", null], ["blocks", "b1"], ["my-bookings"], ["finance-report", "b1", "2026-11-01", "2026-11-30"], ["payments", "b1", "x"], ["payments-window", "b1", "a", "b"], ["refunds-window", "b1", "a", "b"], ["booking-payments", "k1"], ["commissions", "b1"], ["commission-totals", "b1"], ["rules", "b1"], ["payouts", "b1"], ["expenses", "b1", "contas", "a", "b"], ["analytics", "b1", "a", "b"], ["analytics-returns", "b1"], ["analytics-upcoming", "b1"], ["service-sales", "b1"], ["outbox", "b1"], ["outbox-summary", "b1"], ["inbound", "b1"]]
    const fora = [["services", "b1"], ["professionals", "b1"], ["site-profile", "b1"], ["plan-usage", "b1"], ["my-barbershops", "u1"]]
    for (const k of [...operacionais, ...fora]) qc.setQueryData(k, 1)
    await refreshOperational(qc)
    for (const k of operacionais) expect(stale(k), JSON.stringify(k)).toBe(true)
    for (const k of fora) expect(stale(k), JSON.stringify(k)).toBe(false)
    expect(OPERATIONAL_KEYS.size).toBe(24) // + rules (N3: regra de comissão muda as comissões)
  })
})

describe("useRealtimeSync (F05: outra sessão)", () => {
  it("painel: um canal, filtrado pela barbearia, nas 6 tabelas operacionais + os sinais (N1–N3)", () => {
    renderHook(() => useRealtimeSync("painel", { column: "barbershop_id", value: "b1" }), { wrapper })
    expect(fake.painel.channel).toHaveBeenCalledTimes(1)
    const ch = fake.painel.channels[0]
    expect(ch.state.bindings.map((b) => b.table).sort()).toEqual(["bookings", "expenses", "financial_ledger", "inbound_webhook_events", "outbox_events", "payments", "realtime_signals"])
    expect(new Set(ch.state.bindings.map((b) => b.filter))).toEqual(new Set(["barbershop_id=eq.b1"]))
  })

  it("cliente: só as próprias reservas (filtro pela conta)", () => {
    renderHook(() => useRealtimeSync("cliente", { column: "customer_id", value: "u9" }), { wrapper })
    const ch = fake.cliente.channels[0]
    expect(ch.state.bindings).toEqual([expect.objectContaining({ table: "bookings", filter: "customer_id=eq.u9" })])
    expect(fake.painel.channel).not.toHaveBeenCalled()
  })

  it("rajada de eventos vira uma única atualização", () => {
    vi.useFakeTimers()
    const spy = vi.spyOn(qc, "invalidateQueries")
    renderHook(() => useRealtimeSync("painel", { column: "barbershop_id", value: "b1" }), { wrapper })
    const bindings = fake.painel.channels[0].state.bindings
    for (const b of [bindings[0], bindings[1], bindings[0]]) (b.handler as Handler)()
    expect(spy).not.toHaveBeenCalled()
    vi.advanceTimersByTime(400)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it("ao reconectar (SUBSCRIBED de novo) atualiza uma vez; na primeira conexão não", () => {
    vi.useFakeTimers()
    const spy = vi.spyOn(qc, "invalidateQueries")
    renderHook(() => useRealtimeSync("painel", { column: "barbershop_id", value: "b1" }), { wrapper })
    const ch = fake.painel.channels[0]
    ch.state.onStatus!("SUBSCRIBED")
    vi.advanceTimersByTime(400)
    expect(spy).not.toHaveBeenCalled()
    ch.state.onStatus!("CHANNEL_ERROR")
    ch.state.onStatus!("SUBSCRIBED")
    vi.advanceTimersByTime(400)
    expect(spy).toHaveBeenCalledTimes(1)
  })

  it("troca de barbearia e saída fecham o canal anterior no mesmo cliente (sem canal abandonado)", () => {
    const { rerender, unmount } = renderHook(({ id }) => useRealtimeSync("painel", id ? { column: "barbershop_id", value: id } : null), { wrapper, initialProps: { id: "b1" as string | null } })
    rerender({ id: "b2" })
    expect(fake.painel.removeChannel).toHaveBeenCalledTimes(1)
    expect(fake.painel.channels).toHaveLength(1)
    expect(fake.painel.channels[0].state.bindings[0].filter).toBe("barbershop_id=eq.b2")
    rerender({ id: null }) // sair da conta / sem barbearia: nenhum canal
    expect(fake.painel.channels).toHaveLength(0)
    unmount()
    expect(fake.painel.channel).toHaveBeenCalledTimes(2)
  })
})
