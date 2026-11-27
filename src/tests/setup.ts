import "@testing-library/jest-dom"

// O jsdom não tem matchMedia (o carrossel do embla usa para as opções responsivas). No navegador existe.
if (typeof window !== "undefined" && !window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({ matches: false, media: query, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent: () => false }) as MediaQueryList
}

// Observadores que o carrossel (embla) usa e o jsdom não tem.
if (typeof window !== "undefined") {
  const w = window as unknown as Record<string, unknown>
  if (!("IntersectionObserver" in window)) {
    w.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} takeRecords() { return [] } } as unknown as typeof IntersectionObserver
  }
  if (!("ResizeObserver" in window)) {
    w.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver
  }
}

// Radix Select/Popover usam APIs de ponteiro e rolagem que o jsdom não implementa.
if (typeof window !== "undefined") {
  const proto = Element.prototype as unknown as Record<string, unknown>
  proto.hasPointerCapture ??= () => false
  proto.setPointerCapture ??= () => {}
  proto.releasePointerCapture ??= () => {}
  proto.scrollIntoView ??= () => {}
}

// Nenhum teste abre conexão de verdade: o canal Realtime do Shell (Etapa 2) ligaria no Supabase de produção (o .env
// do projeto) e o WebSocket do Node quebra no jsdom ("must be an instance of Event"). O canal fica "conectando".
class NoSocket extends EventTarget {
  static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3
  readyState = 0; protocol = ""; binaryType = "blob"; bufferedAmount = 0; extensions = ""; url: string
  constructor(url: string) { super(); this.url = url }
  send() {}
  close() {}
}
globalThis.WebSocket = NoSocket as unknown as typeof WebSocket

// Nenhum teste fala com serviço real: o .env aponta para o Supabase de PRODUÇÃO. Requisição para fora da máquina falha na
// hora (o teste que precisar de rede deve simular o fetch com vi.fn).
const realFetch = globalThis.fetch
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = input instanceof Request ? input.url : String(input)
  if (/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/.test(url)) return Promise.reject(new Error(`teste tentou acessar a rede: ${new URL(url).host}`))
  return realFetch(input, init)
}) as typeof fetch
