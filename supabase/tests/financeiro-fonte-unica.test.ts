/* eslint-disable @typescript-eslint/no-explicit-any */
// @vitest-environment node
//
// F04 (auditoria 2026-11-26): "Recebido" tem uma fonte só, a mesma do Resumo (gráfico, origem, movimentações), do
// Início e das Análises: pagamentos CONFIRMADOS (data da confirmação) menos estornos (data do estorno), no fuso da
// barbearia. Um lançamento do razão sem pagamento (pagamento apagado fora do sistema) não vira receita, e o razão
// continua intacto. PostgreSQL local (PGlite).
import { readdirSync, readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const AMBIENTE = readFileSync("supabase/tests/assinatura-sem-cobranca.test.ts", "utf8").split("const AMBIENTE = `")[1].split("`")[0]
const db = new PGlite({ extensions: { btree_gist } })
const U = (n: string) => `00000000-0000-4000-8000-0000000000${n}`
const ID = { dono: U("a1"), cli: U("d1") }
let loja = "", corte = "", prof = "", dia = ""
let seq = 0
let aConfirmar = ""

async function as<T>(user: string, fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role")
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user])
  await db.exec("set role authenticated")
  try { return await fn() } finally { await db.exec("reset role") }
}
const sql = async (q: string, p: unknown[] = []) => (await db.query<Record<string, any>>(q, p)).rows
const um = async (user: string, q: string, p: unknown[] = []) => Object.values((await as(user, () => sql(q, p)))[0] ?? {})[0] as any
const reservar = async (idx: number) => {
  const livres = (await sql("select slot_inicio from get_availability($1, $2, $3, $4) order by 1", [loja, corte, prof, dia])).map((r) => r.slot_inicio)
  return um(ID.cli, "select create_booking($1, $2, $3, $4, 'Maria', '64992750733', false, false, $5)", [loja, corte, prof, livres[idx], `r-${++seq}`]) as Promise<string>
}
const pagar = async (booking: string, valor: number, confirmar = true) => {
  const p = await um(ID.dono, "select register_payment($1, $2, 'pix', 1, $3)", [booking, valor, `p-${++seq}`])
  if (confirmar) await um(ID.dono, "select confirm_payment($1)", [p])
  return p as string
}
const recebido = async () => Number(await um(ID.dono, "select recebido_centavos from finance_report($1, (now() - interval '3 days')::date, (now() + interval '3 days')::date)", [loja]))
/** A conta das telas (Resumo, Análises): confirmados − estornos, lidos das próprias tabelas. */
const telas = async () => Number((await sql(
  "select (select coalesce(sum(valor_centavos), 0) from payments where barbershop_id = $1 and confirmado_em is not null) - (select coalesce(sum(valor_centavos), 0) from refunds where barbershop_id = $1) v", [loja]))[0].v)

beforeAll(async () => {
  await db.exec(AMBIENTE)
  for (const f of readdirSync("supabase/migrations").filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"))
  for (const [n, id] of Object.entries(ID)) await sql("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${n}@example.test`, { full_name: n }])
  loja = await um(ID.dono, "select create_barbershop('Barbearia Central', 'barbearia-central')")
  corte = (await as(ID.dono, () => sql("insert into services (barbershop_id, nome, preco_centavos, duracao_min) values ($1, 'Corte', 5000, 30) returning id", [loja])))[0].id
  prof = await um(ID.dono, "select save_professional($1, null, 'Ana', true, $2)", [loja, [corte]])
  await um(ID.dono, "select save_working_hours($1, $2)", [prof, JSON.stringify([0, 1, 2, 3, 4, 5, 6].map((dow) => ({ dow, inicio_min: 540, fim_min: 1080 })))])
  dia = (await sql("select ((now() at time zone 'America/Sao_Paulo')::date + 1)::text d"))[0].d
}, 120_000)
afterAll(async () => { await db.close() })

describe("F04: Recebido com uma fonte só", () => {
  it("pagamento parcial, estorno parcial e pagamento a confirmar: o relatório bate com as telas", async () => {
    const [a, b, c] = [await reservar(0), await reservar(4), await reservar(8)]
    await pagar(a, 3000); await pagar(a, 2000) // pago em duas partes
    const pb = await pagar(b, 5000)
    await um(ID.dono, "select refund_payment($1, 1500, 'troco', $2)", [pb, `e-${++seq}`])
    aConfirmar = await pagar(c, 5000, false) // a confirmar: fora do caixa
    expect(await recebido()).toBe(8500)
    expect(await recebido()).toBe(await telas())
  })

  it("pagamento apagado fora do sistema: o lançamento fica no razão, mas não vira receita (era o R$ 100 da TICO)", async () => {
    const p = aConfirmar // o plano de teste limita as reservas: usa o pagamento que estava a confirmar
    await um(ID.dono, "select confirm_payment($1)", [p])
    await sql("delete from payments where id = $1", [p]) // como superusuário: nenhuma função do sistema faz isto
    expect(Number((await sql("select count(*) n from financial_ledger where ref_id = $1 and tipo = 'pagamento'", [p]))[0].n)).toBe(1)
    expect(await recebido()).toBe(await telas())
    expect(await recebido()).toBe(8500)
  })
})
