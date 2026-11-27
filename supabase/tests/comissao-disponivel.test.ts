/* eslint-disable @typescript-eslint/no-explicit-any */
// @vitest-environment node
//
// F09 (opção A, aprovada em 2026-11-27) e F20: a comissão nasce PREVISTA na conclusão (preço da reserva, regra
// congelada) e só fica DISPONÍVEL para repasse na proporção do que foi pago e confirmado (líquido de estornos).
// Pagamentos parciais liberam a parte; estorno antes do repasse reduz; o já repassado nunca muda nem é estornado; a
// soma dos repasses nunca passa da comissão. Totais calculados no banco (commission_totals), sem o corte de 200.
// PostgreSQL local (PGlite): migrations de produção + a 0062. Concorrência por gatilhos de teste (uma conexão só).
import { readdirSync, readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

const AMBIENTE = readFileSync("supabase/tests/assinatura-sem-cobranca.test.ts", "utf8").split("const AMBIENTE = `")[1].split("`")[0]
const db = new PGlite({ extensions: { btree_gist } })
const U = (n: string) => `00000000-0000-4000-8000-0000000000${n}`
const ID = { dono: U("a1"), donoB: U("a2"), barbAna: U("b1"), barbBia: U("b2"), cli: U("d1") }
let loja = "", lojaB = "", corte = "", barba = "", ana = "", bia = "", caio = "", legado = ""
let seq = 0

async function as<T>(user: string | null, fn: () => Promise<T>): Promise<T> {
  await db.exec("reset role")
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user ?? ""])
  await db.exec(`set role ${user ? "authenticated" : "anon"}`)
  try { return await fn() } finally { await db.exec("reset role") }
}
const sql = async (q: string, p: unknown[] = []) => (await db.query<Record<string, any>>(q, p)).rows
const de = (user: string | null, q: string, p: unknown[] = []) => as(user, () => sql(q, p))
const um = async (user: string | null, q: string, p: unknown[] = []) => Object.values((await de(user, q, p))[0] ?? {})[0] as any
const erro = async (user: string | null, q: string, p: unknown[] = []) => { try { await de(user, q, p); return "OK" } catch (e) { return String((e as Error).message) } }

/** Atendimento concluído (a reserva é gravada direto no passado; concluir é pela função, que congela a comissão). */
async function atendimento(prof: string, svc = corte, preco = 5000) {
  const h = ++seq
  const [b] = await sql(
    `insert into bookings (barbershop_id, professional_id, customer_id, service_id, servico_nome, preco_centavos, duracao_min, inicio, fim, status, cliente_nome, cliente_whatsapp)
     values ($1, $2, $3, $4, 'Serviço', $5, 30, now() - ($6 || ' hours')::interval, now() - ($6 || ' hours')::interval + interval '30 minutes', 'confirmado', 'Maria', '64992750733') returning id`,
    [loja, prof, ID.cli, svc, preco, String(h)])
  await de(ID.dono, "select set_booking_status($1, 'concluido')", [b.id])
  return b.id as string
}
const pagar = async (booking: string, valor: number, confirmar = true) => {
  const p = await um(ID.dono, "select register_payment($1, $2, 'pix', 1, $3)", [booking, valor, `p-${++seq}`])
  if (confirmar) await de(ID.dono, "select confirm_payment($1)", [p])
  return p as string
}
const estornar = (pagamento: string, valor: number) => um(ID.dono, "select refund_payment($1, $2, 'teste', $3)", [pagamento, valor, `e-${++seq}`])
const repassar = (prof: string, chave = `r-${++seq}`) => um(ID.dono, "select create_payout($1, $2)", [prof, chave])
const valorRepasse = async (id: string) => Number((await sql("select valor_centavos v from payouts where id = $1", [id]))[0].v)
const comissao = async (booking: string) => (await sql("select valor_centavos, repassado_centavos, status from commissions where booking_id = $1", [booking]))[0]
const totais = async (user: string, shop = loja) => Object.fromEntries((await de(user, "select * from commission_totals($1)", [shop])).map((r) => [r.professional_id, r]))
const agenda = (v: string) => db.query("select set_config('teste.agenda', $1, false)", [v])

beforeAll(async () => {
  await db.exec(AMBIENTE)
  for (const f of readdirSync("supabase/migrations").filter((x) => x.endsWith(".sql") && x < "0062").sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, "utf8"))
  for (const [n, id] of Object.entries(ID)) await sql("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [id, `${n}@example.test`, { full_name: n }])
  loja = await um(ID.dono, "select create_barbershop('Barbearia Central', 'barbearia-central')")
  lojaB = await um(ID.donoB, "select create_barbershop('Outra Barbearia', 'outra-barbearia')")
  corte = (await de(ID.dono, "insert into services (barbershop_id, nome, preco_centavos, duracao_min) values ($1, 'Corte', 5000, 30) returning id", [loja]))[0].id
  barba = (await de(ID.dono, "insert into services (barbershop_id, nome, preco_centavos, duracao_min) values ($1, 'Barba', 3333, 30) returning id", [loja]))[0].id
  ana = await um(ID.dono, "select save_professional($1, null, 'Ana', true, $2)", [loja, [corte, barba]])
  bia = await um(ID.dono, "select save_professional($1, null, 'Bia', true, $2)", [loja, [corte, barba]])
  caio = await um(ID.dono, "select save_professional($1, null, 'Caio', true, $2)", [loja, [corte, barba]])
  for (const b of [ID.barbAna, ID.barbBia]) await sql("insert into memberships (barbershop_id, profile_id, papel) values ($1, $2, 'barbeiro')", [loja, b])
  await de(ID.dono, "select link_professional($1, $2)", [ana, ID.barbAna])
  await de(ID.dono, "select link_professional($1, $2)", [bia, ID.barbBia])
  await de(ID.dono, "select save_commission_rule($1, null, null, 'percentual', 4000)", [loja]) // 40% para todos
  await de(ID.dono, "select save_commission_rule($1, $2, null, 'fixo', 1500)", [loja, bia]) // Bia: R$ 15 fixo

  // Antes da 0062: atendimento NÃO pago da Ana repassado pela regra antiga (comissão inteira). Fica como está.
  legado = await atendimento(ana)
  await repassar(ana, "legado")
  await db.exec(readFileSync(readdirSync("supabase/migrations").map((f) => `supabase/migrations/${f}`).find((f) => f.includes("/0062"))!, "utf8"))

  await db.exec(`
    create function public.sim_concorrencia() returns trigger language plpgsql as $f$
    declare a text := current_setting('teste.agenda', true);
    begin
      if tg_table_name = 'payouts' and a like 'B:%' then -- estorno no meio do repasse
        perform set_config('teste.agenda', '', false);
        perform public.refund_payment(split_part(a, ':', 2)::uuid, split_part(a, ':', 3)::int, 'concorrente', 'b-' || new.id);
      elsif tg_table_name = 'payouts' and a like 'P:%' then -- confirmação de pagamento no meio do repasse
        perform set_config('teste.agenda', '', false);
        perform public.confirm_payment(split_part(a, ':', 2)::uuid);
      elsif tg_table_name = 'financial_ledger' and a like 'A:%' then
        if new.tipo = 'estorno' then -- repasse no meio do estorno
          perform set_config('teste.agenda', '', false);
          perform public.create_payout(split_part(a, ':', 2)::uuid, 'a-' || new.ref_id);
        end if;
      end if;
      return new;
    end $f$;
    create trigger sim_payouts after insert on public.payouts for each row execute function public.sim_concorrencia();
    create trigger sim_ledger after insert on public.financial_ledger for each row execute function public.sim_concorrencia();
    grant execute on function public.sim_concorrencia() to authenticated;
  `)
}, 120_000)
afterAll(async () => { await db.close() })

describe("F09 opção A: prevista × disponível", () => {
  it("já repassada pela regra antiga fica preservada (comissão inteira, repasse e status iguais)", async () => {
    expect(await comissao(legado)).toEqual({ valor_centavos: 2000, repassado_centavos: 2000, status: "liquidada" })
    expect(Number((await sql("select sum(valor_centavos) s from payouts where idempotency_key = 'legado'"))[0].s)).toBe(2000)
  })

  it("concluído sem pagamento: prevista R$ 20, nada disponível, repasse recusado", async () => {
    const b = await atendimento(ana)
    expect(await comissao(b)).toEqual({ valor_centavos: 2000, repassado_centavos: 0, status: "provisionada" })
    expect(await erro(ID.dono, "select create_payout($1, 'nada')", [ana])).toMatch(/nothing_to_pay/)
    const p = await pagar(b, 2500, false) // a confirmar: ainda não libera
    expect(await erro(ID.dono, "select create_payout($1, 'nada2')", [ana])).toMatch(/nothing_to_pay/)
    await de(ID.dono, "select confirm_payment($1)", [p])
    expect(await valorRepasse(await repassar(ana))).toBe(1000) // metade paga: metade da comissão
    expect(await comissao(b)).toEqual({ valor_centavos: 2000, repassado_centavos: 1000, status: "provisionada" })
    expect(await erro(ID.dono, "select create_payout($1, 'nada3')", [ana])).toMatch(/nothing_to_pay/)
    await pagar(b, 2500) // quitou
    expect(await valorRepasse(await repassar(ana))).toBe(1000)
    expect(await comissao(b)).toEqual({ valor_centavos: 2000, repassado_centavos: 2000, status: "liquidada" })
  })

  it("arredondamento: 3 parcelas de R$ 11,11 sobre R$ 33,33 (40% = R$ 13,33) repassam 444 + 445 + 444 = 1333, sem sobra", async () => {
    const b = await atendimento(ana, barba, 3333)
    const partes: number[] = []
    for (let i = 0; i < 3; i++) { await pagar(b, 1111); partes.push(await valorRepasse(await repassar(ana))) }
    expect(partes).toEqual([444, 445, 444])
    expect(await comissao(b)).toEqual({ valor_centavos: 1333, repassado_centavos: 1333, status: "liquidada" })
  })

  it("fixa (Bia, R$ 15) também é proporcional até a quitação", async () => {
    const b = await atendimento(bia)
    await pagar(b, 2000)
    expect(await valorRepasse(await repassar(bia))).toBe(600)
    await pagar(b, 3000)
    expect(await valorRepasse(await repassar(bia))).toBe(900)
    expect(await comissao(b)).toEqual({ valor_centavos: 1500, repassado_centavos: 1500, status: "liquidada" })
  })

  it("estorno antes do repasse reduz; depois, o estorno que deixaria o disponível abaixo do repassado é recusado", async () => {
    const b = await atendimento(ana)
    const p = await pagar(b, 5000)
    await estornar(p, 1500)
    expect(await valorRepasse(await repassar(ana))).toBe(1400) // 40% de R$ 35
    const estornos = Number((await sql("select count(*) n from refunds where payment_id = $1", [p]))[0].n)
    expect(await erro(ID.dono, "select refund_payment($1, 100, 'tarde', 'tarde-1')", [p])).toMatch(/commission_settled/)
    expect(Number((await sql("select count(*) n from refunds where payment_id = $1", [p]))[0].n)).toBe(estornos)
    expect(await comissao(b)).toEqual({ valor_centavos: 2000, repassado_centavos: 1400, status: "provisionada" })
  })

  it("estorno total antes de qualquer repasse cancela a comissão, como antes", async () => {
    const b = await atendimento(ana)
    const p = await pagar(b, 5000)
    await estornar(p, 5000)
    expect((await comissao(b)).status).toBe("cancelada")
    expect(await erro(ID.dono, "select create_payout($1, 'nada4')", [ana])).toMatch(/nothing_to_pay/)
  })

  it("repasse repetido com a mesma chave não duplica; a soma dos repasses nunca passa da comissão", async () => {
    const b = await atendimento(ana)
    await pagar(b, 5000)
    const ids = await Promise.all(Array.from({ length: 5 }, () => repassar(ana, "mesma-chave")))
    expect(new Set(ids).size).toBe(1)
    expect(await valorRepasse(ids[0])).toBe(2000)
    expect(await erro(ID.dono, "select create_payout($1, 'outra-chave')", [ana])).toMatch(/nothing_to_pay/)
    expect((await sql("select count(*) n from commissions where repassado_centavos > valor_centavos"))[0].n).toBe(0)
    // razão: cada repasse lançado uma vez, pelo valor pago
    expect(Number((await sql("select -sum(valor_centavos) s from financial_ledger where tipo = 'repasse'"))[0].s)).toBe(Number((await sql("select sum(valor_centavos) s from payouts"))[0].s))
  })
})

describe("F09 opção A: operações simultâneas", () => {
  it("estorno no meio do repasse: o repasse é recusado (payout_conflict) e nada fica gravado", async () => {
    const b = await atendimento(caio)
    const p = await pagar(b, 5000)
    const antes = { repasses: (await sql("select count(*) n from payouts"))[0].n, estornos: (await sql("select count(*) n from refunds"))[0].n }
    await agenda(`B:${p}:5000`)
    expect(await erro(ID.dono, "select create_payout($1, 'conc-b')", [caio])).toMatch(/payout_conflict/)
    await agenda("")
    expect({ repasses: (await sql("select count(*) n from payouts"))[0].n, estornos: (await sql("select count(*) n from refunds"))[0].n }).toEqual(antes)
    expect(await comissao(b)).toEqual({ valor_centavos: 2000, repassado_centavos: 0, status: "provisionada" })
  })

  it("repasse no meio do estorno: o repasse paga só o que sobrou depois do estorno", async () => {
    await repassar(caio, "caio-zera") // paga o atendimento do caso anterior
    const b = await atendimento(caio)
    const p = await pagar(b, 5000)
    await agenda(`A:${caio}`)
    await estornar(p, 2500)
    await agenda("")
    expect(await comissao(b)).toEqual({ valor_centavos: 2000, repassado_centavos: 1000, status: "provisionada" })
  })

  it("pagamento confirmado no meio do repasse: entra no repasse seguinte, nunca em dobro", async () => {
    const b = await atendimento(caio)
    await pagar(b, 2500)
    const p2 = await pagar(b, 2500, false)
    await agenda(`P:${p2}`)
    const r1 = await repassar(caio)
    await agenda("")
    expect(await valorRepasse(r1)).toBe(1000)
    expect(await valorRepasse(await repassar(caio))).toBe(1000)
    expect(await comissao(b)).toEqual({ valor_centavos: 2000, repassado_centavos: 2000, status: "liquidada" })
  })
})

describe("F20: totais no banco, sem o corte de 200", () => {
  it("mais de 200 comissões: commission_totals e o repasse somam todas", async () => {
    const svc = (await de(ID.dono, "insert into services (barbershop_id, nome, preco_centavos, duracao_min) values ($1, 'Pezinho', 1000, 10) returning id", [loja]))[0].id
    // 210 atendimentos concluídos da Bia (fixo R$ 15 limitado ao preço = R$ 10), 150 pagos
    await sql(`insert into bookings (barbershop_id, professional_id, customer_id, service_id, servico_nome, preco_centavos, duracao_min, inicio, fim, status, cliente_nome, cliente_whatsapp)
      select $1, $2, $3, $4, 'Pezinho', 1000, 10, now() - make_interval(days => 30, mins => g * 15), now() - make_interval(days => 30, mins => g * 15 - 10), 'confirmado', 'Maria', '64992750733'
      from generate_series(1, 210) g`, [loja, bia, ID.cli, svc])
    const ids = (await sql("select id from bookings where service_id = $1 order by inicio", [svc])).map((r) => r.id as string)
    for (const id of ids) await de(ID.dono, "select set_booking_status($1, 'concluido')", [id])
    for (const id of ids.slice(0, 150)) await pagar(id, 1000)
    const t = (await totais(ID.dono))[bia]
    expect(Number(t.disponivel_centavos)).toBe(150 * 1000)
    expect(Number(t.aguardando_centavos)).toBe(60 * 1000)
    const r = await repassar(bia)
    expect(await valorRepasse(r)).toBe(150 * 1000)
    const depois = (await totais(ID.dono))[bia]
    expect([Number(depois.disponivel_centavos), Number(depois.aguardando_centavos)]).toEqual([0, 60 * 1000])
    expect(Number(depois.repassado_centavos)).toBe(Number((await sql("select sum(valor_centavos) s from payouts where professional_id = $1", [bia]))[0].s))
    expect(Number(depois.repasses)).toBe(Number((await sql("select count(*) n from payouts where professional_id = $1", [bia]))[0].n))
  })

  it("barbeiro vê só os próprios totais; outra barbearia e visitante não veem nada", async () => {
    expect(Object.keys(await totais(ID.barbBia))).toEqual([bia])
    expect(Object.keys(await totais(ID.barbAna))).toEqual([ana])
    expect(Object.keys(await totais(ID.donoB))).toEqual([])
    expect(Object.keys(await totais(ID.dono)).sort()).toEqual([ana, bia, caio].sort())
    expect(await erro(null, "select * from commission_totals($1)", [loja])).toMatch(/permission denied/)
    expect(Object.keys(await totais(ID.donoB, lojaB))).toEqual([])
  })

  it("Resumo: 'não repassadas' + 'já repassadas' = comissões do mês (resultado igual); repasse parcial conta como repassado", async () => {
    const r = (await de(ID.dono, "select * from finance_report($1, (now() - interval '60 days')::date, (now() + interval '1 day')::date)", [loja]))[0]
    const c = (await sql("select sum(valor_centavos - repassado_centavos) filter (where status = 'provisionada') nao, sum(repassado_centavos) filter (where status <> 'cancelada') ja from commissions where barbershop_id = $1", [loja]))[0]
    expect(Number(r.comissoes_provisionadas_centavos)).toBe(Number(c.nao))
    expect(Number(r.comissoes_liquidadas_centavos)).toBe(Number(c.ja))
  })
})

describe("reversão da 0062", () => {
  it("é recusada enquanto houver repasse parcial (a regra antiga pagaria a comissão inteira de novo)", async () => {
    expect(Number((await sql("select count(*) n from commissions where status = 'provisionada' and repassado_centavos > 0"))[0].n)).toBeGreaterThan(0)
    await expect(db.exec(readFileSync("supabase/aplicar/reverter-0062.sql", "utf8"))).rejects.toThrow(/reversao_bloqueada/)
    await db.exec("rollback")
    expect(Number((await sql("select count(*) n from information_schema.columns where table_name = 'commissions' and column_name = 'repassado_centavos'"))[0].n)).toBe(1)
  })
})
