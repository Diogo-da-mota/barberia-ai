/* eslint-disable @typescript-eslint/no-explicit-any */
// @vitest-environment node
//
// 0066 (Etapa 4 do plano comercial, 2026-11-27): avisos de cancelamento e de atendimento concluído pelo WhatsApp.
// Os eventos já entravam na fila (0021) e já tinham texto (buildMessage); agora cada barbearia liga cada aviso, começando
// DESLIGADO, e só sai o que aconteceu DEPOIS da ativação. O resto a própria fila cancela ('aviso_desligado'). PGlite.
import { readdirSync, readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const AMBIENTE = readFileSync("supabase/tests/assinatura-sem-cobranca.test.ts", "utf8").split("const AMBIENTE = `")[1].split("`")[0]
const db = new PGlite({ extensions: { btree_gist } })
const U = (n: string) => `00000000-0000-4000-8000-0000000000${n}`
const ID = { dono: U("a1"), donoB: U("a2"), barb: U("b1"), cli: U("d1") }
let loja = "", outra = "", corte = "", ana = "", seq = 0

async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role")
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""])
  await db.exec(`set role ${user ? "authenticated" : "anon"}`)
  try { return await fn() } finally { await db.exec("reset role") }
}
const sql = async (q: string, p: unknown[] = []) => (await db.query<Record<string, any>>(q, p)).rows
const de = (user: string | null, q: string, p: unknown[] = []) => as(user, () => sql(q, p))
const fila = () => sql("select * from claim_whatsapp_outbox(50)")
const evento = async (booking: string, tipo: string) => (await sql("select status, ultimo_erro from outbox_events where booking_id = $1 and tipo = $2", [booking, tipo]))[0]
const avisos = (user: string, cancelamento: boolean, conclusao: boolean, shop = loja) =>
  de(user, "select save_extra_notices($1, $2, $3)", [shop, cancelamento, conclusao])

/** Reserva futura confirmada, com consentimento de avisos (o cliente aceitou ao reservar). */
async function reserva(horasAte = 48) {
  const h = horasAte + ++seq
  const [b] = await sql(
    `insert into bookings (barbershop_id, professional_id, customer_id, service_id, servico_nome, preco_centavos, duracao_min, inicio, fim, status, cliente_nome, cliente_whatsapp, consent_lembretes)
     values ($1, $2, $3, $4, 'Corte', 5000, 30, now() + ($5 || ' hours')::interval, now() + ($5 || ' hours')::interval + interval '30 minutes', 'confirmado', 'Maria', '64992750733', true) returning id`,
    [loja, ana, ID.cli, corte, String(h)])
  return b.id as string
}
/** Atendimento já realizado (no passado), para concluir. */
async function realizado() {
  const h = ++seq
  const [b] = await sql(
    `insert into bookings (barbershop_id, professional_id, customer_id, service_id, servico_nome, preco_centavos, duracao_min, inicio, fim, status, cliente_nome, cliente_whatsapp, consent_lembretes)
     values ($1, $2, $3, $4, 'Corte', 5000, 30, now() - ($5 || ' hours')::interval, now() - ($5 || ' hours')::interval + interval '30 minutes', 'confirmado', 'Maria', '64992750733', true) returning id`,
    [loja, ana, ID.cli, corte, String(h)])
  return b.id as string
}

beforeAll(async () => {
  await db.exec(AMBIENTE)
  await db.exec("create publication supabase_realtime")
  for (const f of readdirSync("supabase/migrations").filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"))
  for (const [n, id] of Object.entries(ID)) await sql("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${n}@example.test`, { full_name: n }])
  loja = (await de(ID.dono, "select create_barbershop('Barbearia Central', 'barbearia-central') id"))[0].id
  outra = (await de(ID.donoB, "select create_barbershop('Outra Barbearia', 'outra-barbearia') id"))[0].id
  corte = (await de(ID.dono, "insert into services (barbershop_id, nome, preco_centavos, duracao_min) values ($1, 'Corte', 5000, 30) returning id", [loja]))[0].id
  ana = (await de(ID.dono, "select save_professional($1, null, 'Ana', true, $2) id", [loja, [corte]]))[0].id
  await sql("insert into memberships (barbershop_id, profile_id, papel) values ($1, $2, 'barbeiro')", [loja, ID.barb])
  await sql("insert into integration_accounts (barbershop_id, provider, status, evolution_instance_name) values ($1, 'whatsapp', 'ativo', 'inst_central')", [loja])
}, 120_000)
afterAll(async () => { await db.close() })

describe("avisos de cancelamento e conclusão (0066)", () => {
  it("começam desligados: o evento entra na fila, mas a fila cancela com 'aviso_desligado' e nada sai", async () => {
    expect((await sql("select aviso_cancelamento_desde, aviso_conclusao_desde from barbershops where id = $1", [loja]))[0])
      .toEqual({ aviso_cancelamento_desde: null, aviso_conclusao_desde: null })
    const b = await reserva()
    await de(ID.cli, "select cancel_booking($1)", [b])
    const c = await realizado()
    await de(ID.dono, "select set_booking_status($1, 'concluido')", [c])
    expect((await evento(b, "reserva_cancelada")).status).toBe("pendente")
    expect((await fila()).filter((r) => r.booking_id === b || r.booking_id === c)).toEqual([])
    expect(await evento(b, "reserva_cancelada")).toEqual({ status: "cancelado", ultimo_erro: "aviso_desligado" })
    expect(await evento(c, "atendimento_concluido")).toEqual({ status: "cancelado", ultimo_erro: "aviso_desligado" })
  })

  it("só a gestão da própria barbearia liga ou desliga", async () => {
    await expect(avisos(ID.barb, true, true)).rejects.toThrow(/forbidden/)
    await expect(avisos(ID.donoB, true, true)).rejects.toThrow(/forbidden/)
    await expect(as(null, () => sql("select save_extra_notices($1, true, true)", [loja]))).rejects.toThrow(/permission denied/)
    expect((await sql("select aviso_cancelamento_desde from barbershops where id = $1", [loja]))[0].aviso_cancelamento_desde).toBeNull()
  })

  it("ligado: sai só o que aconteceu depois da ativação, uma vez, para a reserva certa e com o texto padrão", async () => {
    const antes = await reserva()
    await de(ID.cli, "select cancel_booking($1)", [antes])
    await sql("update outbox_events set criado_em = now() - interval '1 hour' where booking_id = $1", [antes])
    await avisos(ID.dono, true, false)
    const depois = await reserva()
    await de(ID.cli, "select cancel_booking($1)", [depois])
    const c = await realizado()
    await de(ID.dono, "select set_booking_status($1, 'concluido')", [c])

    const saiu = (await fila()).filter((r) => [antes, depois, c].includes(r.booking_id))
    expect(saiu.map((r) => [r.booking_id, r.tipo, r.destino, r.instancia, r.modelo])).toEqual([[depois, "reserva_cancelada", "64992750733", "inst_central", null]])
    expect(await evento(antes, "reserva_cancelada")).toEqual({ status: "cancelado", ultimo_erro: "aviso_desligado" })
    expect(await evento(c, "atendimento_concluido")).toEqual({ status: "cancelado", ultimo_erro: "aviso_desligado" })
    expect((await fila()).filter((r) => r.booking_id === depois)).toEqual([]) // já está 'enviando': não sai de novo
  })

  it("ligar de novo mantém a data; conclusão ligada sai; desligar volta a cancelar", async () => {
    const [{ desde: primeira }] = await sql("select aviso_cancelamento_desde desde from barbershops where id = $1", [loja])
    await avisos(ID.dono, true, true)
    expect((await sql("select aviso_cancelamento_desde desde from barbershops where id = $1", [loja]))[0].desde).toEqual(primeira)
    const c = await realizado()
    await de(ID.dono, "select set_booking_status($1, 'concluido')", [c])
    expect((await fila()).filter((r) => r.booking_id === c).map((r) => r.tipo)).toEqual(["atendimento_concluido"])

    await avisos(ID.dono, false, false)
    expect((await sql("select aviso_cancelamento_desde, aviso_conclusao_desde from barbershops where id = $1", [loja]))[0])
      .toEqual({ aviso_cancelamento_desde: null, aviso_conclusao_desde: null })
    const b = await reserva()
    await de(ID.cli, "select cancel_booking($1)", [b])
    expect((await fila()).filter((r) => r.booking_id === b)).toEqual([])
    expect(await evento(b, "reserva_cancelada")).toEqual({ status: "cancelado", ultimo_erro: "aviso_desligado" })
  })

  it("cliente sem consentimento não recebe, mesmo com o aviso ligado; outra barbearia não é afetada", async () => {
    await avisos(ID.dono, true, true)
    const b = await reserva()
    await sql("update bookings set consent_lembretes = false where id = $1", [b])
    await de(ID.cli, "select cancel_booking($1)", [b])
    expect(await evento(b, "reserva_cancelada")).toEqual({ status: "cancelado", ultimo_erro: "sem_consentimento" })
    expect((await fila()).filter((r) => r.booking_id === b)).toEqual([])
    expect((await sql("select aviso_cancelamento_desde from barbershops where id = $1", [outra]))[0].aviso_cancelamento_desde).toBeNull()
  })
})
