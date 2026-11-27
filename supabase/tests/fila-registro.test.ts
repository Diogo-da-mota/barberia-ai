// @vitest-environment node
//
// F12 (auditoria 2026-11-26): o resumo da Central (outbox_summary) separa o que está mesmo na fila do que só fica
// registrado (tipos que a fila não envia pelo WhatsApp). Mesma regra de claim_whatsapp_outbox (0045). PGlite.
import { readdirSync, readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const AMBIENTE = readFileSync("supabase/tests/assinatura-sem-cobranca.test.ts", "utf8").split("const AMBIENTE = `")[1].split("`")[0]
const db = new PGlite({ extensions: { btree_gist } })
const DONO = "00000000-0000-4000-8000-0000000000a1"
let loja = ""
// 0066: cancelamento e conclusão entram (a fila cancela antes os que não podem sair: aviso desligado ou anterior à ativação)
const REGRA = "(e.tipo = 'reserva_confirmada' or e.tipo like 'lembrete\\_%' or e.tipo like 'reativacao\\_%'\n        or (e.tipo = 'reserva_reagendada' and e.max_tentativas = 1) or e.tipo in ('reserva_cancelada', 'atendimento_concluido'))"

beforeAll(async () => {
  await db.exec(AMBIENTE)
  for (const f of readdirSync("supabase/migrations").filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"))
  await db.query("insert into auth.users (id, email) values ($1, 'dono@example.test')", [DONO])
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [DONO])
  await db.exec("set role authenticated")
  loja = (await db.query<{ id: string }>("select create_barbershop('Barbearia Central', 'barbearia-central') id")).rows[0].id
  await db.exec("reset role")
  for (const [tipo, status, max] of [["reserva_confirmada", "pendente", 5], ["lembrete_60min", "pendente", 5], ["reserva_reagendada", "pendente", 1], ["reserva_cancelada", "pendente", 5], ["reserva_criada", "pendente", 5], ["atendimento_concluido", "pendente", 5], ["reserva_reagendada", "pendente", 5], ["reserva_confirmada", "enviado", 5], ["reserva_cancelada", "cancelado", 5]] as const)
    await db.query("insert into outbox_events (barbershop_id, tipo, destino, dedup_key, status, max_tentativas) values ($1, $2, '64992750733', gen_random_uuid()::text, $3, $4)", [loja, tipo, status, max])
}, 120_000)
afterAll(async () => { await db.close() })

describe("outbox_summary (0063)", () => {
  it("'Na fila' conta só o que a fila envia; o resto aparece como registro", async () => {
    await db.exec("set role authenticated")
    const rows = Object.fromEntries((await db.query<{ status: string; total: number }>("select * from outbox_summary($1)", [loja])).rows.map((r) => [r.status, Number(r.total)]))
    await db.exec("reset role")
    expect(rows).toEqual({ pendente: 5, registro: 2, enviado: 1, cancelado: 1 })
  })

  it("a regra é a mesma do envio (claim_whatsapp_outbox e outbox_summary na 0066): mudou lá, muda aqui", () => {
    const sql = readFileSync(readdirSync("supabase/migrations").map((f) => `supabase/migrations/${f}`).find((f) => f.includes("/0066"))!, "utf8")
    expect(sql.split(REGRA).length - 1).toBe(2)
  })
})
