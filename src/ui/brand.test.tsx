/// <reference types="@testing-library/jest-dom/vitest" />
import { fireEvent, render } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { ShopLogoMark } from "./brand"

const mark = (url: string | null | undefined) => render(<ShopLogoMark url={url} alt="Logo da barbearia" />).container

describe("logo da barbearia com a marca Ordem como padrão", () => {
  it("carregando: caixa vazia, nunca a marca antes da logo dela", () => {
    const box = mark(undefined)
    expect(box.querySelector("[data-logo='carregando']")).toBeInTheDocument()
    expect(box.querySelector("img")).toBeNull()
  })

  it("sem logo: símbolo da plataforma", () => {
    expect(mark(null).querySelector("[data-logo='padrao'] img")).toHaveAttribute("src", "/images/marca/ordem-simbolo.png")
  })

  it("com logo: a dela; se o arquivo falhar, o símbolo", () => {
    const box = mark("https://cdn.test/logo.png")
    const img = box.querySelector("img")!
    expect(img).toHaveAttribute("src", "https://cdn.test/logo.png")
    expect(box.querySelector("[data-logo='padrao']")).toBeNull()
    fireEvent.error(img)
    expect(box.querySelector("[data-logo='padrao'] img")).toHaveAttribute("src", "/images/marca/ordem-simbolo.png")
  })
})
