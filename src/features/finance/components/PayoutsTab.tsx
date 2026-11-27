import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ProfessionalTag } from "@/features/catalog/components/ProfessionalPhoto"
import { formatPrice } from "@/features/catalog/domain"
import type { MyBarbershop } from "@/features/home/domain"
import { formatDateTime } from "@/features/booking/domain"
import { cn } from "@/lib/utils"
import { Button } from "@/ui/button"
import { EmptyState } from "@/ui/finance"
import { toast } from "@/ui/sonner"
import { createPayout, fetchCommissionTotals, fetchPayouts } from "../api"
import { financeErrorMessage, newKey } from "../domain"
import { Loading, QueryError, Section, StatStrip } from "./FinanceUI"
import { refreshOperational } from "@/lib/sync"

/** Repasses: o que cada profissional tem a receber e o histórico. Registrar um repasse só anota o pagamento: nenhum dinheiro é movimentado pelo sistema. */
export function PayoutsTab({ shop }: { shop: MyBarbershop }) {
  const queryClient = useQueryClient()
  const tz = shop.fuso ?? "America/Sao_Paulo"
  const totals = useQuery({ queryKey: ["commission-totals", shop.id], queryFn: () => fetchCommissionTotals(shop.id) })
  const payouts = useQuery({ queryKey: ["payouts", shop.id], queryFn: () => fetchPayouts(shop.id) })
  const payout = useMutation({
    mutationFn: (professionalId: string) => createPayout(professionalId, newKey()),
    onSuccess: async () => {
      await refreshOperational(queryClient)
      toast.success("Repasse registrado.")
    },
    onError: (e) => toast.error(financeErrorMessage(e)),
  })

  if (totals.isError) return <QueryError error={totals.error} onRetry={() => void totals.refetch()} />
  if (payouts.isError) return <QueryError error={payouts.error} onRetry={() => void payouts.refetch()} />
  if (!totals.data || !payouts.data) return <Loading label="Carregando repasses" />

  const byProfessional = totals.data
  const sum = (k: "disponivel" | "aguardando" | "repassado" | "repasses") => byProfessional.reduce((t, p) => t + p[k], 0)
  const pendente = sum("disponivel")

  return (
    <div className="flex flex-col gap-4">
      <StatStrip items={[
        { label: "A repassar", value: formatPrice(pendente), tone: pendente > 0 ? "warning" : undefined },
        { label: "Aguardando pagamento", value: formatPrice(sum("aguardando")) },
        { label: "Já repassado", value: formatPrice(sum("repassado")), tone: "income" },
        { label: "Repasses feitos", value: String(sum("repasses")) },
      ]} />

      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Section title="Valores por profissional" description="A comissão é liberada na proporção do pagamento confirmado do atendimento (menos estornos). O repasse só registra o pagamento ao profissional: nenhum dinheiro é movimentado pelo sistema.">
          {byProfessional.length === 0 ? <EmptyState title="Nada a repassar" description="As comissões de atendimentos concluídos aparecem aqui." /> : (
            <ul className="divide-y divide-border">
              {byProfessional.map((p) => (
                <li key={p.id} className="grid grid-cols-2 items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))_auto]">
                  <span className="col-span-2 min-w-0 truncate text-base font-semibold sm:col-span-1"><ProfessionalTag nome={p.nome} path={p.avatar} /></span>
                  <span className="flex flex-col text-sm"><span className="text-xs text-muted-foreground">A repassar</span><span className={cn("font-display font-semibold tabular-nums", p.disponivel > 0 && "text-warning")}>{formatPrice(p.disponivel)}</span></span>
                  <span className="flex flex-col text-sm"><span className="text-xs text-muted-foreground">Aguardando pagamento</span><span className="font-display font-semibold tabular-nums">{formatPrice(p.aguardando)}</span></span>
                  <span className="flex flex-col text-sm"><span className="text-xs text-muted-foreground">Repassado</span><span className="font-display font-semibold tabular-nums">{formatPrice(p.repassado)}</span></span>
                  <Button className="col-span-2 h-11 sm:col-span-1 md:h-10" disabled={payout.isPending || p.disponivel === 0} onClick={() => payout.mutate(p.id)}>
                    {p.disponivel > 0 ? `Repassar ${formatPrice(p.disponivel)}` : "Nada a repassar"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Repasses realizados" className="self-start">
          {payouts.data.length === 0 ? <EmptyState title="Nenhum repasse ainda" description="Cada repasse registrado aparece aqui." /> : (
            <ul className="divide-y divide-border">
              {payouts.data.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                  <span className="min-w-0 text-sm"><span className="font-medium"><ProfessionalTag nome={o.professionals?.nome ?? "Profissional"} path={o.professionals?.avatar_path} /></span> <span className="text-muted-foreground">· {formatDateTime(o.criado_em, tz)}</span></span>
                  <span className="font-display font-semibold tabular-nums">{formatPrice(o.valor_centavos)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  )
}
