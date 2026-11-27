import { useEffect, useState, type KeyboardEvent, type ReactNode } from "react"
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom"
import {
  ArrowRight,
  Banknote,
  BellRing,
  CalendarCheck,
  CalendarDays,
  CalendarX2,
  Check,
  CheckCheck,
  ChevronDown,
  Clock3,
  LayoutDashboard,
  Lock,
  Menu,
  MessageCircle,
  NotebookPen,
  Pause,
  Percent,
  Play,
  Receipt,
  Repeat,
  RotateCcw,
  Scissors,
  ThumbsUp,
  UserPlus,
  Users,
  UserX,
  Wallet,
  type LucideIcon,
} from "lucide-react"
import { AuthDialog } from "@/features/auth/components/AuthDialog"
import {
  CALLBACK_NOTICES,
  panelAuthPath,
  safeNext,
  SESSION_REJECTED_NOTICE,
  toAuthView,
  type AuthRedirectState,
  type AuthView,
  type CallbackError,
} from "@/features/auth/domain"
import { useAuth } from "@/features/auth/hooks/useAuth"
import { cn } from "@/lib/utils"
import { BRAND_NAME, BrandWordmark } from "@/ui/brand"
import { Button } from "@/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/ui/sheet"

const WRAP = "mx-auto w-[min(100%-2.5rem,1200px)] md:w-[min(100%-4rem,1200px)]"
const H2 = "font-bodoni text-4xl leading-[1.05] font-medium tracking-[-0.01em] text-balance lg:text-[56px]"
const SECTION = "scroll-mt-16 py-24 lg:py-32"
const PRESS = "transition-all hover:-translate-y-px active:translate-y-0 active:scale-[.98]"
const GHOST = "border-foreground/30 bg-transparent text-foreground hover:bg-foreground/10"
const BRASS_TEXT = "bg-linear-to-r from-(--lp-brass-light) to-(--lp-brass-deep) bg-clip-text text-transparent"
const IMG = "/images/landing"

// Miniaturas do topo: recortes 3:2 de 300 px das faixas do painel (public/images/banner-*.webp).
const HERO_LINKS = [
  { href: "#recursos", label: "Agenda", photo: "miniatura-agenda" },
  { href: "#como-funciona", label: "Reserva", photo: "miniatura-reservas" },
  { href: "#rotina", label: "Rotina", photo: "miniatura-servicos" },
]

const NAV_LINKS = [
  { href: "#recursos", label: "Recursos" },
  { href: "#como-funciona", label: "Como funciona" },
  { href: "#rotina", label: "Rotina" },
  { href: "#perguntas", label: "Perguntas" },
]

// Telas reais do sistema (public/images/landing/sistema), com dados de uma barbearia de demonstração.
// Para refazer: evidencias/execucao/prints-landing.e2e.mjs.txt
const FEATURES: { tab: string; icon: LucideIcon; title: string; text: string; items: string[]; print: string; path: string; alt: string }[] = [
  {
    tab: "Agenda",
    icon: CalendarDays,
    title: "A agenda do dia por profissional",
    text: "Atendimentos e bloqueios ocupam o mesmo espaço. O barbeiro conclui o atendimento ou marca a falta ali mesmo.",
    items: ["Dia, semana e mês", "Bloqueio de almoço e folga", "Reserva feita pela equipe"],
    print: "agenda",
    path: "/agendamentos",
    alt: "Tela Agendamentos do painel: atendimentos do dia com serviço, horário, cliente, profissional e situação.",
  },
  {
    tab: "Início",
    icon: LayoutDashboard,
    title: "O dia da barbearia em uma tela",
    text: "Quem atende hoje, os próximos horários, o recebido no mês e o calendário, assim que você entra.",
    items: ["Atendimentos de hoje", "Recebido no mês", "Calendário do mês"],
    print: "inicio",
    path: "/dashboard",
    alt: "Tela Início do painel: atendimentos de hoje, próximos horários e calendário do mês.",
  },
  {
    tab: "Serviços",
    icon: Scissors,
    title: "Serviços com foto, preço e duração",
    text: "O mesmo cartão aparece no painel e na página pública da barbearia.",
    items: ["Até 5 fotos por serviço", "Selo de mais vendido", "Duração que bloqueia a agenda"],
    print: "servicos",
    path: "/servicos",
    alt: "Tela Serviços do painel: cartões com foto, duração e preço de cada serviço.",
  },
  {
    tab: "Equipe",
    icon: Users,
    title: "Equipe com a jornada de cada barbeiro",
    text: "Os serviços que cada um atende, horários, pausas e folgas.",
    items: ["Convite da equipe por link", "Horários e pausas por profissional", "Serviços de cada barbeiro"],
    print: "equipe",
    path: "/equipe",
    alt: "Tela Equipe do painel: profissionais com foto e os serviços que cada um atende.",
  },
  {
    tab: "Financeiro",
    icon: Wallet,
    title: "Pagamentos, comissões e contas a pagar",
    text: "Receita confirmada, custos e movimentações do mês, com a comissão de cada profissional.",
    items: ["Registro de PIX, dinheiro e cartão", "Comissões e repasses", "Contas com vencimento"],
    print: "financeiro",
    path: "/financeiro",
    alt: "Tela Financeiro do painel: valores do mês, evolução da receita e origem dos valores.",
  },
]

const FACTS = [
  { value: "3", unit: "etapas", text: "para o cliente reservar pelo celular" },
  { value: "24", unit: "horas", text: "de agenda aberta na página da barbearia" },
  { value: "5", unit: "modelos", text: "de site, com a cor e as fotos da barbearia" },
  { value: "1", unit: "cliente", text: "por horário em cada profissional" },
]

const PAINS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: MessageCircle, title: "Horário pelo WhatsApp", text: "O cliente pergunta se tem vaga e espera a resposta entre um corte e outro." },
  { icon: CalendarX2, title: "Dois no mesmo horário", text: "Anotação em dois lugares vira dois clientes esperando o mesmo barbeiro." },
  { icon: UserX, title: "Falta sem aviso", text: "Ninguém lembra o cliente na véspera, e a cadeira fica vazia." },
  { icon: NotebookPen, title: "Caixa no caderno", text: "Pagamentos, comissões e contas espalhados entre papel e planilha." },
]

const STEPS = [
  {
    title: "Abre a página da barbearia",
    text: "Serviços, profissionais e fotos em um endereço próprio da sua barbearia.",
    print: "site-publico",
    alt: "Página pública da Barbearia Modelo no celular, com o nome da barbearia e a foto de capa.",
  },
  {
    title: "Escolhe profissional, dia e horário",
    text: "Horário ocupado aparece em vermelho, e o sistema confere de novo na confirmação.",
    print: "reserva-horario",
    alt: "Reserva no celular: calendário de novembro e os horários do dia, com os ocupados em vermelho.",
  },
  {
    title: "Confirma pela própria conta",
    text: "Depois, o cliente consulta, reagenda ou cancela pela área dele.",
    print: "minhas-reservas",
    alt: "Área do cliente no celular: reserva de corte e barba confirmada, com os botões Reagendar e Cancelar reserva.",
  },
]

type Tone = "brass" | "income" | "danger"
type RoutineEvent = { icon: LucideIcon; title: string; detail: string; when: string; tone: Tone }

const ROUTINE: RoutineEvent[][] = [
  [
    { icon: CalendarCheck, title: "Reserva confirmada", detail: "Corte e barba, sábado 10:30", when: "agora", tone: "brass" },
    { icon: Repeat, title: "Reserva reagendada", detail: "Pelo próprio cliente", when: "4 min", tone: "brass" },
    { icon: Lock, title: "Bloqueio na agenda", detail: "Almoço, das 12:00 às 13:00", when: "12 min", tone: "brass" },
    { icon: CheckCheck, title: "Atendimento concluído", detail: "Degradê, 30 minutos", when: "25 min", tone: "income" },
  ],
  [
    { icon: BellRing, title: "Lembrete no WhatsApp", detail: "Antes do horário marcado", when: "2 min", tone: "brass" },
    { icon: ThumbsUp, title: "Cliente respondeu SIM", detail: "Presença registrada", when: "6 min", tone: "income" },
    { icon: RotateCcw, title: "Convite de retorno", detail: "Depois do intervalo escolhido", when: "18 min", tone: "brass" },
    { icon: UserPlus, title: "Novo cliente", detail: "Primeira reserva pelo site", when: "40 min", tone: "brass" },
  ],
  [
    { icon: Banknote, title: "Pagamento confirmado", detail: "PIX do corte e barba", when: "1 min", tone: "income" },
    { icon: Clock3, title: "Pagamento a confirmar", detail: "Cartão de débito", when: "9 min", tone: "brass" },
    { icon: Percent, title: "Comissão calculada", detail: "Do profissional, no mês", when: "30 min", tone: "income" },
    { icon: Receipt, title: "Conta paga", detail: "Aluguel do mês", when: "1 h", tone: "danger" },
  ],
]

const TONES: Record<Tone, string> = {
  brass: "bg-(--lp-brass)/15 text-(--lp-brass-light)",
  income: "bg-income/15 text-income",
  danger: "bg-danger/15 text-danger",
}

const QUESTIONS = [
  { question: "Dois clientes podem reservar o mesmo horário?", answer: "Não com o mesmo profissional. O servidor confere o horário de novo na confirmação, e só uma reserva é aceita. Profissionais diferentes podem atender ao mesmo tempo." },
  { question: "O cliente precisa de conta para agendar?", answer: "Serviços e horários ficam abertos para consulta. Para confirmar, consultar o histórico, cancelar ou reagendar, o cliente entra com a própria conta." },
  { question: "O cliente recebe lembrete?", answer: "Sim, pelo WhatsApp da barbearia, depois que a integração é conectada. Ele responde SIM ou NÃO, e a resposta fica registrada na reserva." },
  { question: "Preciso instalar alguma coisa?", answer: "Não. O painel e a página da barbearia funcionam no navegador do computador e do celular." },
  { question: "Uma pessoa pode trabalhar em mais de uma barbearia?", answer: "Pode. O papel vale por barbearia, e os dados de uma não aparecem para a outra." },
  { question: "O que acontece com reservas antigas quando o preço muda?", answer: "Elas continuam iguais. Cada reserva guarda o nome, o preço e a duração do serviço no momento em que foi criada." },
]

const shotSrc = (name: string) => `${IMG}/sistema/${name}.jpg`

/** Setas trocam a aba (padrão de abas acessíveis); o foco acompanha a aba escolhida. */
function useTabs(ids: string[]) {
  const [active, setActive] = useState(0)
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const next = (active + step + ids.length) % ids.length
    setActive(next)
    document.getElementById(ids[next])?.focus()
  }
  return { active, setActive, onKeyDown }
}

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-center gap-3 text-xs font-semibold tracking-[0.16em] text-(--lp-brass) uppercase">
      <span aria-hidden="true" className="h-px w-8 bg-current" />
      {children}
    </p>
  )
}

function SectionHead({ eyebrow, title, text, className }: { eyebrow: string; title: string; text: string; className?: string }) {
  return (
    <div className={cn("flex max-w-[760px] flex-col gap-5", className)}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className={H2}>{title}</h2>
      <p className="max-w-[60ch] text-lg text-muted-foreground">{text}</p>
    </div>
  )
}

/** Moldura de navegador com o endereço real do painel. */
function BrowserFrame({ path, children, className }: { path: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-border bg-background shadow-2xl shadow-black/60", className)}>
      <div aria-hidden="true" className="flex items-center gap-2 border-b border-border px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-foreground/15" />
        <span className="size-2.5 rounded-full bg-foreground/15" />
        <span className="size-2.5 rounded-full bg-foreground/15" />
        <span className="ml-3 min-w-0 truncate rounded-md bg-card px-3 py-1 text-xs text-muted-foreground">barberia-ai.vercel.app{path}</span>
      </div>
      {children}
    </div>
  )
}

/** Vitrine do topo: abas com ícone sobre o cartão; cada aba mostra texto, itens e a tela real ao lado. */
function FeatureShowcase({ access }: { access: Omit<AccessProps, "loading"> }) {
  const { active, setActive, onKeyDown } = useTabs(FEATURES.map((feature) => `aba-${feature.print}`))
  const feature = FEATURES[active]

  return (
    <div className="mt-12 lg:mt-14">
      <div
        role="tablist"
        aria-label="Recursos do painel"
        className="relative z-10 -mb-px flex gap-1 overflow-x-auto px-3 [scrollbar-width:none] lg:justify-center"
      >
        {FEATURES.map(({ tab, icon: Icon, print }, index) => {
          const selected = index === active
          return (
            <button
              key={print}
              id={`aba-${print}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="vitrine-recursos"
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(index)}
              onKeyDown={onKeyDown}
              className={cn(
                "flex h-14 shrink-0 items-center gap-2.5 rounded-t-xl border px-4 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
                selected
                  ? "border-border border-b-card bg-card text-foreground"
                  : "mt-1.5 h-12 border-transparent bg-card/45 text-muted-foreground hover:bg-card/80 hover:text-foreground"
              )}
            >
              <span className={cn("grid size-8 place-items-center rounded-md", selected ? TONES.brass : "bg-foreground/5")}>
                <Icon className="size-4" aria-hidden="true" />
              </span>
              {tab}
            </button>
          )
        })}
      </div>

      <div
        id="vitrine-recursos"
        role="tabpanel"
        aria-labelledby={`aba-${feature.print}`}
        className="grid gap-10 rounded-[20px] border border-border bg-card p-6 shadow-2xl shadow-black/40 sm:p-8 lg:grid-cols-12 lg:items-center lg:gap-10 lg:p-12"
      >
        <div className="flex flex-col gap-5 lg:col-span-4">
          <h3 className="font-bodoni text-3xl leading-[1.08] font-medium text-balance lg:text-[40px]">{feature.title}</h3>
          <p className="text-base text-muted-foreground lg:text-lg">{feature.text}</p>
          <ul className="flex flex-col gap-2.5">
            {feature.items.map((item) => (
              <li key={item} className="flex items-center gap-3 text-base">
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-full", TONES.brass)}>
                  <Check className="size-3.5" aria-hidden="true" />
                </span>
                {item}
              </li>
            ))}
          </ul>
          <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-3">
            <MainAction {...access} />
            <a href="#como-funciona" className="group inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline-offset-8 hover:underline hover:decoration-(--lp-brass)">
              Como funciona
              <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="lg:col-span-8">
          <BrowserFrame path={feature.path}>
            {/* Sem a barra lateral do painel, a tela fica maior e legível. */}
            <div className="grid aspect-[1184/900] overflow-hidden">
              {FEATURES.map((item, index) => (
                <img
                  key={item.print}
                  data-print
                  src={shotSrc(item.print)}
                  srcSet={`${IMG}/sistema/1080/${item.print}.jpg 1080w, ${shotSrc(item.print)} 2160w`}
                  sizes="(min-width: 1024px) 960px, 122vw"
                  alt={item.alt}
                  aria-hidden={index !== active}
                  width={2160}
                  height={1350}
                  loading={index === 0 ? "eager" : "lazy"}
                  decoding="async"
                  className={cn(
                    "col-start-1 row-start-1 -ml-[21.62%] block h-auto w-[121.62%] max-w-none transition-opacity duration-500 motion-reduce:transition-none",
                    index === active ? "opacity-100" : "opacity-0"
                  )}
                />
              ))}
            </div>
          </BrowserFrame>
        </div>
      </div>
    </div>
  )
}

/** Como funciona: as 3 etapas viram abas verticais; o celular ao lado mostra a tela da etapa. */
function StepsShowcase() {
  const { active, setActive, onKeyDown } = useTabs(STEPS.map((step) => `etapa-${step.print}`))

  return (
    <div className="mt-14 grid gap-10 lg:mt-16 lg:grid-cols-12 lg:items-center lg:gap-6">
      <div role="tablist" aria-label="Etapas da reserva" aria-orientation="vertical" className="flex flex-col gap-2 lg:col-span-5">
        {STEPS.map((step, index) => {
          const selected = index === active
          return (
            <button
              key={step.print}
              id={`etapa-${step.print}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls="etapa-tela"
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(index)}
              onKeyDown={onKeyDown}
              className={cn(
                "flex items-start gap-4 rounded-2xl border p-5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
                selected ? "border-(--lp-brass)/50 bg-background shadow-xl shadow-black/30" : "border-transparent hover:bg-background/50"
              )}
            >
              <span
                className={cn(
                  "grid size-9 shrink-0 place-items-center rounded-full border font-bodoni text-lg font-medium",
                  selected ? "border-transparent bg-(--lp-brass) text-(--lp-ink)" : "border-border text-muted-foreground"
                )}
              >
                {index + 1}
              </span>
              <span className="flex flex-col gap-1.5">
                <span className={cn("text-lg leading-tight font-semibold", !selected && "text-foreground/75")}>{step.title}</span>
                <span className="text-base text-muted-foreground">{step.text}</span>
              </span>
            </button>
          )
        })}
      </div>

      <div
        id="etapa-tela"
        role="tabpanel"
        aria-labelledby={`etapa-${STEPS[active].print}`}
        className="landing-brass grid place-items-center rounded-[20px] px-6 py-10 lg:col-span-6 lg:col-start-7 lg:py-14"
      >
        <div className="grid w-full max-w-[270px]">
          {STEPS.map((step, index) => (
            <img
              key={step.print}
              data-print
              src={shotSrc(step.print)}
              alt={step.alt}
              aria-hidden={index !== active}
              width={693}
              height={1500}
              loading="lazy"
              decoding="async"
              className={cn(
                "col-start-1 row-start-1 block h-auto w-full rounded-[2.25rem] border-[7px] border-(--lp-ink) bg-(--lp-ink) shadow-2xl shadow-black/45 transition-opacity duration-500 motion-reduce:transition-none",
                index === active ? "opacity-100" : "opacity-0"
              )}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

function RoutineCard({ icon: Icon, title, detail, when, tone }: RoutineEvent) {
  return (
    <div className="pb-3">
      <div className="flex items-center gap-3 rounded-xl border border-border bg-card p-3.5 shadow-lg shadow-black/25">
        <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", TONES[tone])}>
          <Icon className="size-4" aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold">{title}</span>
          <span className="truncate text-[13px] text-muted-foreground">{detail}</span>
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">{when}</span>
      </div>
    </div>
  )
}

/** Três colunas de eventos que sobem sem parar (pausa no botão ou passando o mouse; parado com movimento reduzido). */
function RoutineWall() {
  const [paused, setPaused] = useState(false)

  return (
    <div className="landing-rotina mt-14 lg:mt-16" data-paused={paused || undefined}>
      <ul aria-label="Exemplos de eventos registrados pelo sistema" className="landing-rotina-mask grid h-[440px] gap-4 overflow-hidden sm:grid-cols-2 lg:h-[520px] lg:grid-cols-3">
        {ROUTINE.map((column, index) => (
          <li key={index} className={cn(index === 2 && "hidden lg:block", index === 1 && "hidden sm:block")}>
            <div className={cn("landing-marquee", index === 1 && "landing-marquee-reverse")}>
              {column.map((event) => (
                <RoutineCard key={event.title} {...event} />
              ))}
              <div aria-hidden="true">
                {column.map((event) => (
                  <RoutineCard key={event.title} {...event} />
                ))}
              </div>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-6 flex justify-center">
        <Button variant="outline" className={cn(PRESS, GHOST, "h-10 gap-2")} onClick={() => setPaused((value) => !value)}>
          {paused ? <Play className="size-4" aria-hidden="true" /> : <Pause className="size-4" aria-hidden="true" />}
          {paused ? "Continuar animação" : "Pausar animação"}
        </Button>
      </div>
    </div>
  )
}

type AccessProps = {
  onOpenAuth: (view: AuthView) => void
  hasSession: boolean
  loading: boolean
}

function Brand() {
  return (
    <a href="#top" className="flex min-h-11 items-center rounded-md">
      <BrandWordmark onDark className="h-8" />
    </a>
  )
}

function MainAction({
  onOpenAuth,
  hasSession,
  size = "default",
  arrow = false,
  className,
}: Omit<AccessProps, "loading"> & { size?: "default" | "lg"; arrow?: boolean; className?: string }) {
  const classes = cn(PRESS, "h-11 md:h-10", size === "lg" && "h-12 px-8 text-base md:h-12", arrow && "h-14 gap-4 rounded-full pr-2 pl-7 md:h-14", className)
  const content = (
    <>
      {hasSession ? "Abrir painel" : "Criar conta"}
      {arrow && (
        <span className="grid size-10 place-items-center rounded-full bg-primary-foreground text-primary">
          <ArrowRight className="size-4" aria-hidden="true" />
        </span>
      )}
    </>
  )
  if (hasSession) {
    return (
      <Button asChild className={classes}>
        <Link to="/dashboard">{content}</Link>
      </Button>
    )
  }
  return (
    <Button className={classes} onClick={() => onOpenAuth("criar-conta")}>
      {content}
    </Button>
  )
}

function Header({ onOpenAuth, hasSession, loading, solid }: AccessProps & { solid: boolean }) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-40 border-b transition-colors duration-300",
        solid ? "border-border bg-background/95 backdrop-blur" : "border-transparent bg-transparent"
      )}
    >
      <div className={cn(WRAP, "grid h-16 grid-cols-[1fr_auto] items-center gap-3 lg:grid-cols-[1fr_auto_1fr]")}>
        <Brand />

        <nav aria-label="Navegação pública" className="hidden items-center gap-8 lg:flex">
          {NAV_LINKS.map(({ href, label }) => (
            <a
              key={href}
              href={href}
              className="text-sm font-medium text-foreground/90 underline-offset-8 transition-colors hover:text-foreground hover:underline hover:decoration-(--lp-brass)"
            >
              {label}
            </a>
          ))}
        </nav>

        <div className={cn("flex items-center justify-end gap-2", loading && "invisible")}>
          {!hasSession && (
            <Button variant="outline" className={cn(PRESS, GHOST, "h-11 md:h-10")} onClick={() => onOpenAuth("entrar")}>
              Entrar
            </Button>
          )}
          <MainAction onOpenAuth={onOpenAuth} hasSession={hasSession} className="hidden sm:inline-flex" />

          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Abrir menu" className="h-11 w-11 hover:bg-foreground/10 lg:hidden">
                <Menu className="h-5 w-5" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent className="landing flex flex-col gap-2 border-border bg-background p-6 text-foreground sm:w-full">
              <SheetTitle className="font-bodoni text-2xl font-medium">Menu</SheetTitle>
              <SheetDescription className="sr-only">Navegue pelas seções da página.</SheetDescription>
              <nav aria-label="Menu da página" className="mt-4 flex flex-col">
                {NAV_LINKS.map(({ href, label }) => (
                  <a key={href} href={href} onClick={() => setMenuOpen(false)} className="flex min-h-12 items-center border-b border-border text-base font-medium">
                    {label}
                  </a>
                ))}
              </nav>
              {!hasSession && (
                <Button
                  className="mt-4 h-12"
                  onClick={() => {
                    setMenuOpen(false)
                    onOpenAuth("criar-conta")
                  }}
                >
                  Criar conta
                </Button>
              )}
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  )
}

export function Landing() {
  const { session, loading } = useAuth()
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const hasSession = Boolean(session)

  // Porta do sistema: /painel/entrar, /painel/criar-conta, /painel/recuperar
  const view = toAuthView(useParams().view ?? null)
  const legacyView = toAuthView(searchParams.get("auth")) // link antigo /?auth=…
  const redirect = location.state as AuthRedirectState
  const sessionRejected = Boolean(redirect?.sessionRejected)
  const next = safeNext(redirect?.from)
  const notice = sessionRejected
    ? SESSION_REJECTED_NOTICE
    : (CALLBACK_NOTICES[searchParams.get("erro") as CallbackError] ?? null)

  // Login concluído: a sessão chega por aqui em todos os métodos de login. Uma sessão
  // recusada pelo servidor não redireciona, o que evita ciclo com o AuthGuard.
  // Conta só de cliente é recusada no painel (PanelGate em routes.tsx), que encerra só a sessão do painel.
  useEffect(() => {
    if (!loading && session && view && !sessionRejected) navigate(next, { replace: true })
  }, [loading, session, view, sessionRejected, next, navigate])

  const openAuth = (target: AuthView) => navigate(panelAuthPath(target))
  const changeView = (target: AuthView) => navigate(panelAuthPath(target), { replace: true, state: location.state })
  const closeAuth = () => navigate("/", { replace: true })
  const access = { onOpenAuth: openAuth, hasSession }
  const [headerSolid, setHeaderSolid] = useState(false)

  // Cabeçalho transparente no topo; sólido ao começar a rolar.
  useEffect(() => {
    const onScroll = () => setHeaderSolid(window.scrollY > 8)
    onScroll()
    window.addEventListener("scroll", onScroll, { passive: true })
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  if (legacyView) {
    const erro = searchParams.get("erro")
    return <Navigate to={`${panelAuthPath(legacyView)}${erro ? `?erro=${encodeURIComponent(erro)}` : ""}`} replace state={location.state} />
  }

  return (
    <div id="top" className="landing min-h-svh bg-background text-foreground">
      <Header {...access} loading={loading} solid={headerSolid} />

      <main>
        <section className="relative isolate flex min-h-svh flex-col overflow-hidden pt-16 lg:min-h-[max(100svh,720px)]">
          {/* Foto, palavra grande, a mesma foto só com as pessoas (máscara feita com o Vision do macOS) e
              escurecimento, nesta ordem: as cabeças ficam na frente da palavra. Enquadramento em .landing-topo. */}
          <div aria-hidden="true" className="landing-topo absolute inset-x-0 top-0 -z-10 h-[72svh] md:h-full">
            <img src={`${IMG}/01-topo.jpg`} alt="" width={1672} height={941} fetchPriority="high" decoding="async" className="absolute inset-0 size-full" />
            <p className="absolute inset-x-0 top-[16%] text-center font-bodoni text-[clamp(3.5rem,min(15vw,24svh),19rem)] leading-none font-bold tracking-[0.22em] pl-[0.22em] text-foreground select-none md:top-[10%]">
              ORDEM
            </p>
            <img src={`${IMG}/01-topo.jpg`} alt="" width={1672} height={941} decoding="async" className="landing-topo-recorte absolute inset-0 size-full" />
            <div className="landing-photo-scrim absolute inset-0" />
          </div>

          <div className={cn(WRAP, "flex flex-1 flex-col justify-end pt-[52svh] pb-4 md:pt-[32svh]")}>
            <h1 className="max-w-[18ch] font-bodoni text-[44px] leading-[1] font-medium tracking-[-0.02em] text-balance sm:text-6xl lg:text-[64px]">
              Agendamento online para barbearias
            </h1>
            <p className="mt-4 max-w-[56ch] text-lg text-foreground/85 lg:text-xl">
              Sua barbearia ganha uma página pública de agendamento, e a agenda de cada barbeiro não aceita dois clientes no mesmo horário.
            </p>
            <div className="mt-7 flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:gap-8">
              <MainAction {...access} size="lg" arrow />
              <a href="#como-funciona" className="group inline-flex min-h-11 items-center gap-3 text-base font-medium">
                <span className="grid size-10 place-items-center rounded-full border border-foreground/60 transition-colors group-hover:border-(--lp-brass) group-hover:bg-foreground/10">
                  <Play className="size-3.5 translate-x-px fill-current" aria-hidden="true" />
                </span>
                Ver como funciona
              </a>
            </div>
            <ul className="mt-7 grid w-full max-w-[440px] grid-cols-3 gap-3 sm:gap-4">
              {HERO_LINKS.map(({ href, label, photo }) => (
                <li key={href}>
                  <a href={href} className="group flex flex-col gap-2">
                    <span className="block aspect-[3/2] overflow-hidden rounded-xl border border-foreground/25 shadow-lg shadow-black/40 transition-colors group-hover:border-(--lp-brass)">
                      <img
                        loading="lazy"
                        src={`${IMG}/${photo}.jpg`}
                        alt=""
                        width={300}
                        height={200}
                        decoding="async"
                        className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                      />
                    </span>
                    <span className="text-sm font-medium">{label}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>

          <div className={cn(WRAP, "flex items-center gap-6 pb-7")}>
            <span aria-hidden="true" className="h-px flex-1 bg-foreground/25" />
            <a href="#recursos" className="group flex min-h-11 items-center gap-3 text-xs font-semibold tracking-[0.3em] text-foreground/85 uppercase">
              Hora marcada, cadeira cheia.
              <ChevronDown className="size-5 transition-transform group-hover:translate-y-0.5" aria-hidden="true" />
            </a>
          </div>
        </section>

        <section id="recursos" className={cn(SECTION, "relative isolate overflow-hidden")}>
          <div aria-hidden="true" className="landing-grid absolute inset-0 -z-10" />
          <div className={WRAP}>
            <SectionHead
              eyebrow="Recursos"
              title="O painel da barbearia, tela por tela"
              text="Agenda, início, serviços, equipe e financeiro. Estas são as telas reais do sistema."
            />
            <FeatureShowcase access={access} />
          </div>

          <dl className={cn(WRAP, "mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-[20px] border border-border bg-border lg:grid-cols-4")}>
            {FACTS.map(({ value, unit, text }) => (
              <div key={unit} className="flex flex-col items-center gap-2 bg-card px-3 py-7 text-center sm:px-6 sm:py-8">
                <dt className="flex items-baseline gap-1.5">
                  <span className={cn("font-bodoni text-5xl leading-none font-medium sm:text-6xl", BRASS_TEXT)}>{value}</span>
                  <span className="font-bodoni text-lg font-medium text-(--lp-brass-light) sm:text-2xl">{unit}</span>
                </dt>
                <dd className="max-w-[24ch] text-sm text-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section id="problema" className={SECTION}>
          <div className={WRAP}>
            <SectionHead
              eyebrow="Soa familiar?"
              title="Agenda no caderno custa cadeira vazia"
              text="Quatro lugares por onde a barbearia perde tempo e cliente toda semana. Cada um guarda um pedaço da mesma informação."
            />
            <div className="relative mt-12 overflow-hidden rounded-[20px] border border-border lg:mt-14">
              <img
                src={`${IMG}/00-referencia.jpg`}
                srcSet={`${IMG}/00-referencia-800.jpg 800w, ${IMG}/00-referencia.jpg 1672w`}
                sizes="(min-width: 1264px) 1200px, 100vw"
                alt=""
                width={1672}
                height={941}
                loading="lazy"
                decoding="async"
                className="block aspect-video h-auto w-full object-cover object-[center_30%] lg:aspect-[21/9]"
              />
              <div aria-hidden="true" className="absolute inset-0 hidden bg-linear-to-r from-(--lp-ground)/70 via-transparent to-(--lp-ground)/60 md:block">
                <span className="absolute top-[14%] left-[5%] flex items-center gap-2.5 rounded-xl border border-border bg-card/95 px-4 py-3 text-sm shadow-xl shadow-black/40">
                  <MessageCircle className="size-4 text-income" />
                  Tem horário amanhã às 15h?
                </span>
                <span className="absolute top-[42%] right-[5%] flex items-center gap-2.5 rounded-xl border border-border bg-card/95 px-4 py-3 text-sm shadow-xl shadow-black/40">
                  <CalendarX2 className="size-4 text-danger" />
                  2 clientes marcados às 15h
                </span>
                <span className="absolute bottom-[12%] left-[9%] flex items-center gap-2.5 rounded-xl border border-border bg-card/95 px-4 py-3 text-sm shadow-xl shadow-black/40">
                  <UserX className="size-4 text-danger" />
                  Cliente das 17h não veio
                </span>
              </div>
            </div>
            <ul className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
              {PAINS.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex flex-col gap-2 border-t border-danger/60 pt-5">
                  <Icon className="mb-1 size-5 text-danger" aria-hidden="true" />
                  <h3 className="text-lg font-semibold">{title}</h3>
                  <p className="text-base text-muted-foreground">{text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="como-funciona" className={cn(SECTION, "border-y border-border bg-card")}>
          <div className={WRAP}>
            <SectionHead
              eyebrow="Do link à cadeira"
              title="Como funciona o agendamento"
              text="São 3 etapas para o cliente, pelo celular. Estas são as telas que ele vê."
            />
            <StepsShowcase />
          </div>
        </section>

        <section aria-label="Comece agora" className="pt-24 lg:pt-32">
          <div className={cn(WRAP, "flex flex-col items-start gap-5 rounded-[28px] border border-border bg-card px-6 py-6 sm:flex-row sm:items-center sm:justify-between sm:rounded-full sm:py-4 sm:pr-4 sm:pl-8")}>
            <div className="flex flex-col gap-1">
              <p className="text-lg font-semibold">Sua barbearia pode receber a primeira reserva hoje.</p>
              <p className="text-sm text-muted-foreground">Crie a conta, cadastre serviços e equipe e divulgue o endereço da página.</p>
            </div>
            <MainAction {...access} className="w-full shrink-0 sm:w-auto" />
          </div>
        </section>

        <section id="rotina" className={SECTION}>
          <div className={WRAP}>
            <SectionHead
              eyebrow="Enquanto você atende"
              title="A rotina da barbearia no automático"
              text="Reserva, lembrete, pagamento e comissão ficam registrados no sistema, sem caderno e sem planilha."
            />
            <RoutineWall />
          </div>
        </section>

        <section id="perguntas" className={cn(SECTION, "border-y border-border bg-card")}>
          <div className="mx-auto w-[min(100%-2.5rem,768px)] md:w-[min(100%-4rem,768px)]">
            <SectionHead eyebrow="Dúvidas" title="Perguntas sobre a plataforma" text="As respostas para quem está conhecendo a Ordem." />
            <div className="mt-10 divide-y divide-border border-y border-border">
              {QUESTIONS.map(({ question, answer }, index) => (
                <details key={question} name="perguntas" open={index === 0} className="group py-2">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                    {question}
                    <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <p className="max-w-[60ch] pb-5 text-base text-muted-foreground">{answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="flex flex-col">
        <div className={cn(WRAP, "py-24 lg:py-32")}>
          <div className="landing-brass flex flex-col items-start gap-6 rounded-[20px] px-8 py-12 sm:px-12 lg:flex-row lg:items-center lg:justify-between lg:px-16 lg:py-16">
            <div className="flex flex-col gap-3">
              <h2 className={cn(H2, "max-w-[16ch]")}>Sua conta na Ordem</h2>
              <p className="max-w-[52ch] text-lg text-muted-foreground">Use sua conta Google ou crie uma com e-mail e senha.</p>
            </div>
            <MainAction
              {...access}
              size="lg"
              className="w-full shrink-0 bg-foreground text-(--lp-brass-light) hover:bg-foreground/90 sm:w-auto"
            />
          </div>
        </div>

        <div className="border-t border-border">
          <div className={cn(WRAP, "grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]")}>
            <div className="flex flex-col gap-3">
              <Brand />
              <p className="max-w-[36ch] text-sm text-muted-foreground">Agenda online, equipe, site e financeiro da barbearia em um só lugar.</p>
            </div>
            <nav aria-label="Rodapé" className="flex flex-col gap-1">
              <p className="mb-2 text-sm font-semibold">A plataforma</p>
              {NAV_LINKS.map(({ href, label }) => (
                <a key={href} href={href} className="flex min-h-11 items-center text-sm text-foreground/75 hover:text-foreground hover:underline md:min-h-8">
                  {label}
                </a>
              ))}
            </nav>
            <div className="flex flex-col gap-1">
              <p className="mb-2 text-sm font-semibold">Acesso</p>
              <Link to="/acesso" className="flex min-h-11 items-center text-sm text-foreground/75 hover:text-foreground hover:underline md:min-h-8">
                Sou cliente de uma barbearia
              </Link>
              <Link to={hasSession ? "/dashboard" : panelAuthPath("entrar")} className="flex min-h-11 items-center text-sm text-foreground/75 hover:text-foreground hover:underline md:min-h-8">
                {hasSession ? "Abrir painel" : "Entrar no painel"}
              </Link>
            </div>
            <p className="border-t border-border pt-6 text-[13px] text-muted-foreground sm:col-span-2 lg:col-span-3">
              © {new Date().getFullYear()} {BRAND_NAME}. Telas do sistema com dados de uma barbearia de demonstração; telefones desfocados.
            </p>
          </div>
        </div>
      </footer>

      <AuthDialog
        open={Boolean(view) && !loading && (!session || sessionRejected)}
        view={view}
        next={next}
        notice={notice}
        onViewChange={changeView}
        onClose={closeAuth}
      />
    </div>
  )
}
