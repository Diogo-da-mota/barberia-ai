/* eslint-disable @typescript-eslint/no-explicit-any */
// @vitest-environment node
//
// N1–N3 (Etapa 5, 2026-11-27): o que não chegava ao vivo em outra sessão. O Realtime não entrega exclusão filtrada e o
// barbeiro não lê pagamentos nem o razão (RLS, correto). Gatilhos gravam um SINAL pequeno (barbearia, profissional,
// tabela) em realtime_signals, publicado e filtrado por barbearia no MESMO canal: exclusão de despesa, bloqueio, regra de
// comissão, e pagamento confirmado/estorno/repasse para o barbeiro. O RLS limita o barbeiro aos sinais do próprio card.
import { readdirSync, readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const AMBIENTE = readFileSync("supabase/tests/assinatura-sem-cobranca.test.ts", "utf8").split("const AMBIENTE = `")[1].split("`")[0]
const db = new PGlite({ extensions: { btree_gist } })
const U = (n: string) => `00000000-0000-4000-8000-0000000000${n}`
const ID = { dono: U("a1"), donoB: U("a2"), barbAna: U("b1"), cli: U("d1") }
let loja = "", corte = "", ana = "", bia = "", seq = 0

async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role")
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""])
  await db.exec(`set role ${user ? "authenticated" : "anon"}`)
  try { return await fn() } finally { await db.exec("reset role") }
}
const sql = async (q: string, p: unknown[] = []) => (await db.query<Record<string, any>>(q, p)).rows
const de = (user: string | null, q: string, p: unknown[] = []) => as(user, () => sql(q, p))
const um = async (user: string | null, q: string, p: unknown[] = []) => Object.values((await de(user, q, p))[0] ?? {})[0] as any
const ultimo = async () => (await sql("select tabela, professional_id from realtime_signals order by id desc limit 1"))[0]
const total = async () => Number((await sql("select count(*) n from realtime_signals"))[0].n)

/** Atendimento concluído (reserva gravada no passado; concluir pela função congela a comissão de 40%). */
async function atendimento(prof: string) {
  const h = ++seq
  const [b] = await sql(
    `insert into bookings (barbershop_id, professional_id, customer_id, service_id, servico_nome, preco_centavos, duracao_min, inicio, fim, status, cliente_nome, cliente_whatsapp)
     values ($1, $2, $3, $4, 'Corte', 5000, 30, now() - ($5 || ' hours')::interval, now() - ($5 || ' hours')::interval + interval '30 minutes', 'confirmado', 'Maria', '64992750733') returning id`,
    [loja, prof, ID.cli, corte, String(h)])
  await de(ID.dono, "select set_booking_status($1, 'concluido')", [b.id])
  return b.id as string
}

beforeAll(async () => {
  await db.exec(AMBIENTE)
  await db.exec("create publication supabase_realtime")
  for (const f of readdirSync("supabase/migrations").filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"))
  for (const [n, id] of Object.entries(ID)) await sql("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${n}@example.test`, { full_name: n }])
  loja = await um(ID.dono, "select create_barbershop('Barbearia Central', 'barbearia-central')")
  await um(ID.donoB, "select create_barbershop('Outra Barbearia', 'outra-barbearia')")
  corte = (await de(ID.dono, "insert into services (barbershop_id, nome, preco_centavos, duracao_min) values ($1, 'Corte', 5000, 30) returning id", [loja]))[0].id
  ana = await um(ID.dono, "select save_professional($1, null, 'Ana', true, $2)", [loja, [corte]])
  bia = await um(ID.dono, "select save_professional($1, null, 'Bia', true, $2)", [loja, [corte]])
  await sql("insert into memberships (barbershop_id, profile_id, papel) values ($1, $2, 'barbeiro')", [loja, ID.barbAna])
  await de(ID.dono, "select link_professional($1, $2)", [ana, ID.barbAna])
  await de(ID.dono, "select save_commission_rule($1, null, null, 'percentual', 4000)", [loja])
}, 120_000)
afterAll(async () => { await db.close() })

describe("realtime_signals (0064)", () => {
  it("só ela entra na publicação além das 6 da Etapa 2", async () => {
    const t = (await sql("select tablename t from pg_publication_tables where pubname = 'supabase_realtime' order by 1")).map((r) => r.t)
    expect(t).toEqual(["bookings", "expenses", "financial_ledger", "inbound_webhook_events", "outbox_events", "payments", "realtime_signals"])
  })

  it("N2: excluir uma despesa gera sinal da barbearia (o Realtime não entrega a exclusão filtrada)", async () => {
    const id = "00000000-0000-4000-8000-00000000e001"
    await de(ID.dono, "select create_expense($1, $2, 'Luz', 'Energia', 10000, current_date, 'pix', null, null, null, null)", [id, loja])
    const antes = await total()
    await de(ID.dono, "select delete_expense($1)", [id])
    expect(await total()).toBe(antes + 1)
    expect(await ultimo()).toEqual({ tabela: "expenses", professional_id: null })
  })

  it("N3: bloqueio criado e removido e regra de comissão salva e removida geram sinal; ocupação de reserva não", async () => {
    const bloco = await um(ID.dono, "select create_block($1, $2, now() + interval '2 days', now() + interval '2 days 1 hour', 'Médico')", [loja, bia])
    expect(await ultimo()).toEqual({ tabela: "occupancies", professional_id: bia })
    await de(ID.dono, "select delete_block($1)", [bloco])
    expect(await ultimo()).toEqual({ tabela: "occupancies", professional_id: bia })
    const regra = await um(ID.dono, "select save_commission_rule($1, $2, null, 'fixo', 1500)", [loja, bia])
    expect(await ultimo()).toEqual({ tabela: "commission_rules", professional_id: bia })
    await de(ID.dono, "select delete_commission_rule($1)", [regra])
    expect(await ultimo()).toEqual({ tabela: "commission_rules", professional_id: bia })
    const antes = await total()
    await sql("insert into occupancies (barbershop_id, professional_id, kind, periodo) values ($1, $2, 'booking', tstzrange(now() + interval '3 days', now() + interval '3 days 30 minutes', '[)'))", [loja, ana])
    expect(await total()).toBe(antes)
  })

  it("N1: confirmar pagamento, estornar e repassar avisam o card do barbeiro; pagamento só declarado não", async () => {
    const b = await atendimento(ana)
    const antes = await total()
    const p = await um(ID.dono, "select register_payment($1, 5000, 'pix', 1, 'p-n1')", [b])
    expect(await total()).toBe(antes)
    await de(ID.dono, "select confirm_payment($1)", [p])
    expect(await ultimo()).toEqual({ tabela: "payments", professional_id: ana })
    await de(ID.dono, "select refund_payment($1, 1000, 'x', 'e-n1')", [p])
    expect(await ultimo()).toEqual({ tabela: "refunds", professional_id: ana })
    await de(ID.dono, "select create_payout($1, 'r-n1')", [ana])
    expect(await ultimo()).toEqual({ tabela: "payouts", professional_id: ana })
  })

  it("RLS: a gestão vê os sinais da barbearia; o barbeiro só os do próprio card; outra barbearia e visitante nada", async () => {
    const daLoja = Number((await sql("select count(*) n from realtime_signals where barbershop_id = $1", [loja]))[0].n)
    expect(Number(await um(ID.dono, "select count(*) from realtime_signals"))).toBe(daLoja)
    const doCard = Number((await sql("select count(*) n from realtime_signals where professional_id = $1", [ana]))[0].n)
    expect(doCard).toBeGreaterThan(0)
    expect(Number(await um(ID.barbAna, "select count(*) from realtime_signals"))).toBe(doCard)
    expect(Number(await um(ID.donoB, "select count(*) from realtime_signals"))).toBe(0)
    await expect(de(null, "select 1 from realtime_signals")).rejects.toThrow(/permission denied/)
    await expect(de(ID.dono, "insert into realtime_signals (barbershop_id, tabela) values ($1, 'x')", [loja])).rejects.toThrow(/permission denied/)
  })

  // achado na validação em produção: o sinal da cascata apontava para a barbearia que estava sendo apagada (FK)
  it("apagar a barbearia inteira (cascata de bloqueios e regras) não quebra por causa dos sinais", async () => {
    const outra = await um(ID.dono, "select create_barbershop('Para Apagar', 'para-apagar')")
    const prof = await um(ID.dono, "select save_professional($1, null, 'Zé', true, '{}')", [outra])
    await de(ID.dono, "select create_block($1, $2, now() + interval '5 days', now() + interval '5 days 1 hour', null)", [outra, prof])
    await de(ID.dono, "select save_commission_rule($1, null, null, 'percentual', 4000)", [outra])
    await sql("delete from barbershops where id = $1", [outra])
    expect(Number((await sql("select count(*) n from realtime_signals where barbershop_id = $1", [outra]))[0].n)).toBe(0)
  })

  it("não acumula: sinais com mais de 1 hora saem no sinal seguinte", async () => {
    await sql("update realtime_signals set criado_em = now() - interval '2 hours'")
    const bloco = await um(ID.dono, "select create_block($1, $2, now() + interval '4 days', now() + interval '4 days 1 hour', null)", [loja, bia])
    expect(await total()).toBe(1)
    await de(ID.dono, "select delete_block($1)", [bloco])
  })
})
