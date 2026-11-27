/// <reference types="@testing-library/jest-dom/vitest" />
// F03 (auditoria 2026-11-26): com mais de uma barbearia da equipe, a pessoa escolhe qual administrar; a escolha vale
// para todas as telas, fica guardada por conta e cai na primeira se a unidade escolhida não estiver mais na lista.
import { act, renderHook, waitFor } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import type { ReactNode } from "react"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ fetchMyBarbershops: vi.fn() }))
vi.mock("@/features/auth/hooks/useAuth", () => ({ useAuth: () => ({ session: { user: { id: "u1" } }, loading: false }) }))
vi.mock("@/features/home/api", () => ({ fetchMyBarbershops: mocks.fetchMyBarbershops }))

import { selectBarbershop, useActiveBarbershop } from "./useActiveBarbershop"

const shop = (id: string, papel: string) => ({ id, nome: `Barbearia ${id}`, slug: id, endereco: null, status: "ativo", fuso: "America/Sao_Paulo", papel })
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>

beforeEach(() => {
  localStorage.clear()
  mocks.fetchMyBarbershops.mockResolvedValue({ status: "ok", barbershops: [shop("a", "proprietario"), shop("b", "barbeiro"), shop("c", "cliente")] })
})

describe("useActiveBarbershop (F03)", () => {
  it("começa pela primeira da equipe e lista só as da equipe para escolher", async () => {
    const { result } = renderHook(() => useActiveBarbershop(), { wrapper })
    await waitFor(() => expect(result.current.state).toBe("ready"))
    expect(result.current.active?.id).toBe("a")
    expect(result.current.options?.map((s) => s.id)).toEqual(["a", "b"])
  })

  it("trocar de unidade muda a ativa e o papel (gestão numa, barbeiro na outra) e fica guardado para a conta", async () => {
    const { result } = renderHook(() => useActiveBarbershop(), { wrapper })
    await waitFor(() => expect(result.current.state).toBe("ready"))
    act(() => selectBarbershop("u1", "b"))
    expect(result.current.active?.id).toBe("b")
    expect(result.current.canManage).toBe(false)
    const outra = renderHook(() => useActiveBarbershop(), { wrapper })
    await waitFor(() => expect(outra.result.current.active?.id).toBe("b"))
  })

  it("unidade guardada que saiu da lista (ou de cliente) cai na primeira da equipe", async () => {
    selectBarbershop("u1", "c")
    const { result } = renderHook(() => useActiveBarbershop(), { wrapper })
    await waitFor(() => expect(result.current.state).toBe("ready"))
    expect(result.current.active?.id).toBe("a")
  })
})
