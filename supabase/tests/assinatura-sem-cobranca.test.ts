/* eslint-disable @typescript-eslint/no-explicit-any */
// @vitest-environment node
//
// F02/F08 (auditoria 2026-11-26): enquanto o plano não tem cobrança (plans.comercial = false), o fim do teste grátis
// não bloqueia a barbearia; suspensão/cancelamento e limites do plano continuam valendo; a página pública sabe
// antes da confirmação se a barbearia aceita reservas. PostgreSQL local (PGlite); nada toca o banco remoto.
import { readdirSync, readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const U = (n: string) => `00000000-0000-4000-8000-0000000000${n}`
const ID = { dono: U("a1"), cli: U("d1") }
const AMBIENTE = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, email_confirmed_at timestamptz default now(), raw_user_meta_data jsonb not null default '{}');
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid, metadata jsonb);
  create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
  alter table storage.objects enable row level security;
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`
const db = new PGlite({ extensions: { btree_gist } })
let loja = "", corte = "", ana = ""
let seq = 0

async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role")
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""])
  await db.exec(`set role ${user ? "authenticated" : "anon"}`)
  try { return await fn() } finally { await db.exec("reset role") }
}
const sql = async (q: string, p: unknown[] = []) => (await db.query<Record<string, any>>(q, p)).rows
const de = (user: string | null, q: string, p: unknown[] = []) => as(user, () => sql(q, p))
const erro = async (user: string | null, q: string, p: unknown[] = []) => { try { await de(user, q, p); return "OK" } catch (e) { return String((e as Error).message) } }
const assinatura = (status: string, trialAte: string) =>
  sql(`update subscriptions set status = $2, trial_ate = now() + $3::interval where barbershop_id = $1`, [loja, status, trialAte])
const reservar = async () => {
  const dia = (await sql("select ((now() at time zone 'America/Sao_Paulo')::date + 2)::text d"))[0].d
  const h = (await sql("select slot_inicio from get_availability($1, $2, $3, $4) order by 1", [loja, corte, ana, dia]))[seq * 4].slot_inicio
  return erro(ID.cli, "select create_booking($1, $2, $3, $4, 'Maria', '64992750733', false, false, $5)", [loja, corte, ana, h, `k${++seq}`])
}
const permite = async () => (await de(ID.dono, "select permite_novos from get_plan_usage($1)", [loja]))[0].permite_novos
const aceita = async () => (await de(null, "select get_public_shop('barbearia-central') -> 'aceita_reservas' v"))[0].v

beforeAll(async () => {
  await db.exec(AMBIENTE)
  for (const f of readdirSync("supabase/migrations").filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"))
  for (const [n, id] of Object.entries(ID)) await sql("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${n}@example.test`, { full_name: n }])
  loja = (await de(ID.dono, "select create_barbershop('Barbearia Central', 'barbearia-central') id"))[0].id
  corte = (await de(ID.dono, "insert into services (barbershop_id, nome, preco_centavos, duracao_min) values ($1, 'Corte', 5000, 30) returning id", [loja]))[0].id
  ana = (await de(ID.dono, "select save_professional($1, null, 'Ana', true, $2) id", [loja, [corte]]))[0].id
  await de(ID.dono, "select save_working_hours($1, $2)", [ana, JSON.stringify([0, 1, 2, 3, 4, 5, 6].map((dow) => ({ dow, inicio_min: 540, fim_min: 1080 })))])
}, 120_000)

afterAll(async () => { await db.close() })

describe("assinatura sem cobrança (F02) e disponibilidade pública (F08)", () => {
  it("teste grátis em dia: reserva e página pública liberadas", async () => {
    expect(await reservar()).toBe("OK")
    expect(await permite()).toBe(true)
    expect(await aceita()).toBe(true)
  })

  it("teste vencido em plano SEM cobrança não bloqueia (reserva, ativação, painel e página pública)", async () => {
    await assinatura("trial", "-1 day")
    expect(await reservar()).toBe("OK")
    expect(await erro(ID.dono, "select save_professional($1, null, 'Bia', true, $2)", [loja, [corte]])).toBe("OK")
    expect(await permite()).toBe(true)
    expect(await aceita()).toBe(true)
  })

  it("teste vencido em plano COM cobrança volta a bloquear (estrutura futura preservada)", async () => {
    await sql("update plans set comercial = true where id = 'inicial'")
    try {
      expect(await reservar()).toMatch(/subscription_inactive/)
      expect(await permite()).toBe(false)
      expect(await aceita()).toBe(false)
    } finally {
      await sql("update plans set comercial = false where id = 'inicial'")
    }
  })

  it("suspensa e cancelada bloqueiam mesmo sem cobrança; a página pública avisa antes", async () => {
    for (const status of ["suspensa", "cancelada"]) {
      await assinatura(status, "30 days")
      expect(await reservar(), status).toMatch(/subscription_inactive/)
      expect(await permite(), status).toBe(false)
      expect(await aceita(), status).toBe(false)
    }
    await assinatura("trial", "14 days")
  })

  it("inadimplente segue a carência de 7 dias (regra existente)", async () => {
    await sql("update subscriptions set status = 'inadimplente', periodo_fim = now() - interval '8 days' where barbershop_id = $1", [loja])
    expect(await reservar()).toMatch(/subscription_inactive/)
    await assinatura("trial", "14 days")
  })

  it("limite de profissionais do plano continua valendo com o teste vencido", async () => {
    await assinatura("trial", "-1 day")
    for (const n of ["C", "D", "E"]) await de(ID.dono, "select save_professional($1, null, $2, true, $3)", [loja, n, [corte]])
    expect(await erro(ID.dono, "select save_professional($1, null, 'F', true, $2)", [loja, [corte]])).toMatch(/plan_limit/)
    await assinatura("trial", "14 days")
  })
})
