import { describe, expect, it } from "vitest";

import { celulaVizinha, direcaoNaEdicao, direcaoNaGrade, identificadorDaCelula } from "./navegacao";

const IDS = ["a", "b", "c"];
const COLUNAS = ["nome", "preco"] as const;

describe("celulaVizinha", () => {
  it("Tab percorre a linha e passa para a próxima", () => {
    expect(celulaVizinha(IDS, COLUNAS, { id: "a", coluna: "nome" }, "proxima")).toEqual({ id: "a", coluna: "preco" });
    expect(celulaVizinha(IDS, COLUNAS, { id: "a", coluna: "preco" }, "proxima")).toEqual({ id: "b", coluna: "nome" });
    expect(celulaVizinha(IDS, COLUNAS, { id: "b", coluna: "nome" }, "anterior")).toEqual({ id: "a", coluna: "preco" });
  });

  it("devolve null nas pontas, sem dar a volta", () => {
    expect(celulaVizinha(IDS, COLUNAS, { id: "c", coluna: "preco" }, "proxima")).toBeNull();
    expect(celulaVizinha(IDS, COLUNAS, { id: "a", coluna: "nome" }, "anterior")).toBeNull();
    expect(celulaVizinha(IDS, COLUNAS, { id: "a", coluna: "preco" }, "direita")).toBeNull();
    expect(celulaVizinha(IDS, COLUNAS, { id: "a", coluna: "nome" }, "acima")).toBeNull();
    expect(celulaVizinha(IDS, COLUNAS, { id: "c", coluna: "nome" }, "abaixo")).toBeNull();
  });

  it("setas ficam na mesma linha ou coluna", () => {
    expect(celulaVizinha(IDS, COLUNAS, { id: "b", coluna: "nome" }, "direita")).toEqual({ id: "b", coluna: "preco" });
    expect(celulaVizinha(IDS, COLUNAS, { id: "b", coluna: "preco" }, "esquerda")).toEqual({ id: "b", coluna: "nome" });
    expect(celulaVizinha(IDS, COLUNAS, { id: "b", coluna: "preco" }, "abaixo")).toEqual({ id: "c", coluna: "preco" });
  });

  it("célula que saiu da lista não tem vizinha", () => {
    expect(celulaVizinha(IDS, COLUNAS, { id: "z", coluna: "nome" }, "proxima")).toBeNull();
  });
});

describe("teclas", () => {
  it("Enter só navega quando a planilha pede", () => {
    expect(direcaoNaEdicao({ key: "Enter", shiftKey: false }, { enter: false })).toBeNull();
    expect(direcaoNaEdicao({ key: "Enter", shiftKey: false }, { enter: true })).toBe("abaixo");
    expect(direcaoNaEdicao({ key: "Enter", shiftKey: true }, { enter: true })).toBe("acima");
    expect(direcaoNaEdicao({ key: "Tab", shiftKey: true }, { enter: false })).toBe("anterior");
  });

  it("setas andam pela grade; outras teclas não", () => {
    expect(direcaoNaGrade({ key: "ArrowDown", shiftKey: false })).toBe("abaixo");
    expect(direcaoNaGrade({ key: "a", shiftKey: false })).toBeNull();
  });

  it("identifica a célula por linha e coluna", () => {
    expect(identificadorDaCelula({ id: "a", coluna: "nome" })).toBe("a:nome");
  });
});
