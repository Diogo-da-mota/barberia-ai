import { CircleCheck, Circle, Rocket } from "lucide-react"
import { Link } from "react-router-dom"
import { Button } from "@/ui/button"
import { SettingsCard } from "@/ui/settings-card"

/** O que a barbearia já tem para receber reserva: serviço ativo, profissional ativo com serviço e horário de atendimento. */
export type SetupState = { servicos: boolean; profissionais: boolean; horarios: boolean }

const STEPS: { key: keyof SetupState; label: string; hint: string; to: string }[] = [
  { key: "servicos", label: "Cadastre um serviço", hint: "Nome, preço e duração.", to: "/servicos" },
  { key: "profissionais", label: "Cadastre um profissional", hint: "Quem atende e quais serviços faz.", to: "/equipe" },
  { key: "horarios", label: "Defina os horários de atendimento", hint: "Na Equipe, aba Horários do profissional. Sem horário, a agenda não abre vagas.", to: "/equipe" },
]

/** Primeiros passos (gestão): some quando os três passos estão feitos. Sem os dados (`null`), não aparece. */
export function SetupSteps({ state }: { state: SetupState | null | undefined }) {
  if (!state || STEPS.every((s) => state[s.key])) return null
  const feitos = STEPS.filter((s) => state[s.key]).length
  return (
    <SettingsCard icon={Rocket} title="Primeiros passos" hint={`${feitos} de ${STEPS.length} concluídos. Falta pouco para receber a primeira reserva.`}>
      <ol aria-label="Primeiros passos" className="flex flex-col divide-y divide-border">
        {STEPS.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
            <div className="flex min-w-0 items-start gap-3">
              {state[s.key] ? <CircleCheck aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" /> : <Circle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />}
              <div className="min-w-0">
                <p className="text-sm font-semibold">
                  {s.label}
                  {state[s.key] && <span className="sr-only"> (concluído)</span>}
                </p>
                <p className="text-xs text-muted-foreground">{s.hint}</p>
              </div>
            </div>
            {!state[s.key] && (
              <Button asChild size="sm" variant="outline">
                <Link to={s.to} aria-label={`Abrir: ${s.label}`}>Abrir</Link>
              </Button>
            )}
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">Depois, copie o link da página em Meu site e envie aos seus clientes.</p>
    </SettingsCard>
  )
}
