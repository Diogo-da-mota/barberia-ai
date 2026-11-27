import { useQuery } from "@tanstack/react-query"
import { fetchMedia, publicMediaUrl } from "../api"

/**
 * URL da logo da barbearia (a mesma de /site), no formato de `ShopLogoMark`: undefined = carregando (caixa vazia);
 * null = sem barbearia, sem logo ou sem permissão de ler (a tela mostra a marca Ordem).
 */
export function useShopLogo(shopId: string | null | undefined): string | null | undefined {
  const media = useQuery({ queryKey: ["site-media", shopId], queryFn: () => fetchMedia(shopId!), enabled: Boolean(shopId), staleTime: 1000 * 60 * 5 })
  if (!shopId) return null
  if (media.isPending) return undefined
  const logo = media.data?.find((item) => item.kind === "logo")
  return logo ? publicMediaUrl(logo.storage_path) : null
}
