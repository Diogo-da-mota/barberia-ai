// @vitest-environment node
//
// F05 (auditoria 2026-11-26): só as 6 tabelas operacionais entram na publicação do Realtime (nada de "todas as
// tabelas"); repetir a migration não quebra; sem a publicação (ex.: PGlite dos outros testes) ela não faz nada.
// O RLS de cada tabela continua decidindo quem recebe cada linha. PostgreSQL local (PGlite).
import { readdirSync, readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const AMBIENTE = readFileSync("supabase/tests/assinatura-sem-cobranca.test.ts", "utf8").split("const AMBIENTE = `")[1].split("`")[0]
const db = new PGlite({ extensions: { btree_gist } })
const ESPERADAS = ["bookings", "expenses", "financial_ledger", "inbound_webhook_events", "outbox_events", "payments", "realtime_signals"] // + 0064 (sinais)
const publicadas = async () => (await db.query<{ t: string }>("select tablename t from pg_publication_tables where pubname = 'supabase_realtime' order by 1")).rows.map((r) => r.t)

beforeAll(async () => {
  await db.exec(AMBIENTE)
  await db.exec("create publication supabase_realtime") // como no Supabase: existe e começa vazia
  for (const f of readdirSync("supabase/migrations").filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"))
}, 120_000)
afterAll(async () => { await db.close() })

describe("publicação do Realtime (0060)", () => {
  it("publica só as tabelas operacionais (6 da 0060 + sinais da 0064), todas com RLS ligado", async () => {
    expect(await publicadas()).toEqual(ESPERADAS)
    const rls = (await db.query<{ t: string; r: boolean }>("select relname t, relrowsecurity r from pg_class where relnamespace = 'public'::regnamespace and relname = any($1)", [ESPERADAS])).rows
    expect(rls.every((x) => x.r)).toBe(true)
    expect((await db.query<{ a: boolean }>("select puballtables a from pg_publication where pubname = 'supabase_realtime'")).rows[0].a).toBe(false)
  })

  it("aplicar de novo não quebra nem duplica", async () => {
    const f = readdirSync("supabase/migrations").find((x) => x.startsWith("0060"))!
    await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"))
    expect(await publicadas()).toEqual(ESPERADAS)
  })
})
