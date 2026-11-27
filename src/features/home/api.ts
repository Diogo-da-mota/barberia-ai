import { supabase } from "@/lib/supabase"
import type { MyBarbershop, Papel } from "./domain"

/** Resposta do PostgREST quando a tabela ainda não existe no banco. */
const TABLE_NOT_FOUND = "PGRST205"

export type MyBarbershopsResult =
  | { status: "ok"; barbershops: MyBarbershop[] }
  | { status: "unavailable" }

type MembershipRow = {
  papel: Papel
  barbershops: (Omit<MyBarbershop, "papel"> & { criado_em?: string }) | null
}

export async function fetchMyBarbershops(userId: string): Promise<MyBarbershopsResult> {
  const { data, error } = await supabase
    .from("memberships")
    .select("papel, barbershops(id, nome, slug, endereco, status, fuso, criado_em)")
    .eq("profile_id", userId)

  if (error) {
    if (error.code === TABLE_NOT_FOUND) return { status: "unavailable" }
    throw error
  }

  // Ordem fixa (a mais antiga primeiro): sem ela, a barbearia "padrão" do painel podia mudar sozinha (F03)
  const rows = (data as unknown as MembershipRow[]).sort((a, b) => (a.barbershops?.criado_em ?? "").localeCompare(b.barbershops?.criado_em ?? ""))
  return {
    status: "ok",
    barbershops: rows.flatMap(({ papel, barbershops }) => {
      if (!barbershops) return []
      const shop = { ...barbershops }
      delete shop.criado_em // só para ordenar
      return [{ ...shop, papel }]
    }),
  }
}
