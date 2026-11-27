/// <reference types="@testing-library/jest-dom/vitest" />

// F08 (auditoria 2026-11-26): a página pública sabe ANTES da reserva se a barbearia aceita reservas (get_public_shop
// devolve aceita_reservas, a mesma regra do gatilho do banco). Sem a chave (banco sem a 0059) segue como antes.
import { fireEvent, render, screen } from "@testing-library/react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter, Route, Routes } from "react-router-dom"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { ThemeProvider } from "@/lib/theme"

const mocks = vi.hoisted(() => ({ getPublicShop: vi.fn(), getSession: vi.fn(), onAuthStateChange: vi.fn() }))

vi.mock("@/features/auth/services/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/auth/services/auth")>()),
  getSession: mocks.getSession,
  onAuthStateChange: mocks.onAuthStateChange,
}))
vi.mock("../api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../api")>()), getPublicShop: mocks.getPublicShop }))
vi.mock("@/features/site/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/features/site/api")>()), fetchLoginPhoto: vi.fn().mockResolvedValue(null) }))

import { PublicShop } from "./PublicShop"

const SHOP = {
  id: "b1", nome: "Barbearia Central", slug: "barbearia-central", endereco: null, telefone: null, fuso: "America/Sao_Paulo",
  services: [{ id: "s1", nome: "Corte", descricao: null, preco_centavos: 5000, duracao_min: 30, imagem_path: null, fotos: [] }],
  professionals: [{ id: "p1", nome: "Ana", avatar_path: null, service_ids: ["s1"] }],
}

function renderShop() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={["/barbearia-central"]}>
          <Routes><Route path="/:slug" element={<PublicShop />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.getSession.mockResolvedValue(null)
  mocks.onAuthStateChange.mockReturnValue({ subscription: { unsubscribe: vi.fn() } })
})

describe("PublicShop — barbearia que não aceita reservas (F08)", () => {
  it("mostra o aviso antes e o Reservar não abre a reserva", async () => {
    mocks.getPublicShop.mockResolvedValue({ ...SHOP, aceita_reservas: false })
    renderShop()
    expect(await screen.findByText(/não está recebendo reservas pelo site no momento/i)).toBeInTheDocument()
    fireEvent.click(screen.getAllByRole("button", { name: /reservar/i })[0])
    expect(screen.queryByRole("dialog")).toBeNull()
  })

  it("sem a informação (banco antigo) a reserva abre como antes", async () => {
    mocks.getPublicShop.mockResolvedValue(SHOP)
    renderShop()
    fireEvent.click((await screen.findAllByRole("button", { name: /reservar/i }))[0])
    expect(await screen.findByRole("dialog")).toBeInTheDocument()
    expect(screen.queryByText(/não está recebendo reservas pelo site/i)).toBeNull()
  })

  // F16 (auditoria 2026-11-26): a captura só mostrava "Contato". O aviso existe e fica abaixo do site, depois do Contato.
  it("barbearia sem serviços: mostra 'Agendamento indisponível' explicando que ainda não há serviços", async () => {
    mocks.getPublicShop.mockResolvedValue({ ...SHOP, services: [] })
    renderShop()
    expect(await screen.findByText("Esta barbearia ainda não cadastrou serviços.")).toBeInTheDocument()
    expect(screen.getByText("Agendamento indisponível")).toBeInTheDocument()
  })
})
