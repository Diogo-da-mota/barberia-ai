import { useState } from "react"
import { cn } from "@/lib/utils"

/** Marca da plataforma. Arquivos em public/images/marca (recortes do logo ORDEM, ver CREDITOS.md). */
export const BRAND_NAME = "Ordem"
const WORDMARK = "/images/marca/ordem-logo.png"
const SYMBOL = "/images/marca/ordem-simbolo.png"

/**
 * Palavra ORDEM com o poste. `onDark`: o fundo é sempre escuro (landing, foto) e a marca fica com as cores originais;
 * sem ele, no tema claro a marca escurece (`.marca-auto` no index.css) para manter o contraste.
 */
export function BrandWordmark({ className, onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <img
      src={WORDMARK}
      alt={BRAND_NAME}
      width={457}
      height={120}
      decoding="async"
      draggable={false}
      className={cn("block h-8 w-auto shrink-0 select-none", !onDark && "marca-auto", className)}
    />
  )
}

/** Símbolo (o O com o poste) na placa escura da marca: igual nos dois temas. */
export function BrandSymbol({ className }: { className?: string }) {
  return (
    <span data-logo="padrao" aria-hidden="true" className={cn("flex shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#16100c] p-[8%]", className)}>
      <img src={SYMBOL} alt="" width={160} height={160} decoding="async" draggable={false} className="size-full object-contain" />
    </span>
  )
}

/**
 * Logo da barbearia com a marca da plataforma como padrão, sem troca visível ao carregar.
 * `url`: undefined = ainda carregando → caixa vazia do mesmo tamanho (nunca mostra a marca antes da logo dela);
 * null = a barbearia não enviou logo → símbolo da plataforma; URL = a logo dela (arquivo com erro → símbolo, nunca imagem quebrada).
 */
export function ShopLogoMark({ url, className, alt = "" }: { url: string | null | undefined; className?: string; alt?: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  if (url === undefined) return <span data-logo="carregando" aria-hidden="true" className={cn("shrink-0 rounded-lg bg-muted", className)} />
  if (url && url !== failed) return <img src={url} alt={alt} onError={() => setFailed(url)} className={cn("shrink-0 rounded-lg object-cover", className)} />
  return <BrandSymbol className={className} />
}
