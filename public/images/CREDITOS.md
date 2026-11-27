# Créditos das fotografias do painel

Fotografias de barbearia obtidas no Unsplash (licença Unsplash: uso livre, inclusive comercial, sem atribuição obrigatória).
- `painel-topo.jpg` — interior de barbearia (tijolos aparentes e cadeiras), unsplash.com/photos/2ba37e788b70
- `painel-menu.jpg` — cadeira de barbeiro em couro, unsplash.com/photos/b9245aed614b
Podem ser trocadas por fotos da própria barbearia (substituir os arquivos mantendo o nome).

## Faixas de topo das páginas (WebP)
Fotografias do Unsplash (licença Unsplash), recortadas em faixa horizontal:
- `banner-agenda.webp` — máquinas de corte e tesouras sobre ardósia, unsplash.com/photos/fbc98d665033 (Agendamentos)
- `banner-reservas.webp` — barba com navalha, unsplash.com/photos/58c87691e9af (Minhas reservas)
- `banner-servicos.webp` — barbeiro cortando a barba, unsplash.com/photos/452162b0f3f1 (Serviços)
- O cabeçalho do Financeiro usa `painel-topo.jpg` (já listada acima) encostada à direita, com degradê; foto própria é opcional.

## Marca (Ordem)
- `marca/ordem-logo.png` (palavra ORDEM com o poste, sem a coroa, 457×120) e `marca/ordem-simbolo.png` (o O com o poste, 160×160): recortes do logo fornecido pelo dono do projeto (original em `Docs/Marca/ordem-logo-original.png`). Fundo retirado com o Vision do macOS (`VNGenerateForegroundInstanceMaskRequest`) e as sombras escuras entre as letras pelo brilho (o poste fica fora dessa regra). Trocou o logo: refazer os dois.

## Landing (`/`)
- `landing/00-referencia.jpg` — foto do topo, fornecida pelo dono do projeto (original em `Docs/Scroll Motion/`), convertida para JPEG (qualidade 64) com `sips`.
- `landing/01-topo.jpg` — foto do topo (cabeçalho), de `Docs/Scroll Motion/01-corte.png`, fornecida pelo dono do projeto, convertida para JPEG (qualidade 64) com `sips`.
- `landing/01-topo-mascara.png` — máscara (só transparência) das duas pessoas da mesma foto, parte de cima, feita com o Vision do macOS (`VNGenerateForegroundInstanceMaskRequest`). A página aplica a máscara numa cópia da própria foto (`.landing-topo-recorte`), então as cabeças ficam na frente da palavra BARBERIA. Mesmo tamanho da foto (1672×941): se a foto for trocada, refazer a máscara. (AVIF com transparência gravado pelo macOS aparece vazio no Chrome; não usar.)
- `landing/miniatura-*.jpg` — miniaturas do topo (Agenda, Reserva, Rotina): recorte 3:2 de 300×200 das faixas `banner-agenda.webp`, `banner-reservas.webp` e `banner-servicos.webp` (acima), com `sips`.
- `landing/00-referencia-800.jpg` — a mesma foto com 800 px de largura, para o celular (`srcset`).
- `landing/sistema/*.jpg` — prints reais das telas do Barberia AI (painel no computador; site, reserva e área do cliente no celular), com dados da "Barbearia Modelo" de demonstração e telefones desfocados. Roteiro: `evidencias/execucao/prints-landing.e2e.mjs.txt`. Refazer quando as telas mudarem. `landing/sistema/1080/` = os prints do painel com 1080 px para o celular (`srcset`), feitos com `sips --resampleWidth 1080`: refazer junto.
