import { describe, expect, it } from "vitest";

import { exemplosDaColuna, mapeamentoEfetivo, problemasDoMapeamento, tipoSugerido } from "./mapeamento";
import type { AnaliseDaImportacao } from "./types";

const ANALISE: AnaliseDaImportacao = {
  cabecalho: ["Produto", "SKU", "Preço"],
  amostra: [["Camiseta", "C1", "39,90"], ["", "C2", "49,90"], ["Boné", "C3", ""]],
  sugestao: [{ indice: 0, coluna: "nome" }, { indice: 1, coluna: "codigo" }],
  tiposSugeridos: [null, "TEXTO", "MOEDA"],
};

describe("mapeamento da importação", () => {
  it("a escolha da pessoa vence a sugestão, inclusive para ignorar", () => {
    expect(mapeamentoEfetivo(ANALISE, { 1: null, 2: "preco" })).toEqual([
      { indice: 0, coluna: "nome" },
      { indice: 1, coluna: null },
      { indice: 2, coluna: "preco" },
    ]);
  });

  it("lê o tipo sugerido em lista ou objeto", () => {
    expect(tipoSugerido(ANALISE, 2)).toBe("MOEDA");
    expect(tipoSugerido({ ...ANALISE, tiposSugeridos: { 2: "NUMERO" } }, 2)).toBe("NUMERO");
    expect(tipoSugerido({ ...ANALISE, tiposSugeridos: undefined }, 2)).toBeUndefined();
  });

  it("exemplos pulam células vazias", () => {
    expect(exemplosDaColuna(ANALISE, 0)).toEqual(["Camiseta", "Boné"]);
  });

  it("aponta nome ausente, código ausente no modo atualizar e destino repetido", () => {
    expect(problemasDoMapeamento([{ indice: 0, coluna: "codigo" }], "ADICIONAR")).toEqual([{ tipo: "faltaNome" }]);
    expect(problemasDoMapeamento([{ indice: 0, coluna: "nome" }], "ATUALIZAR_POR_CODIGO")).toEqual([{ tipo: "faltaCodigo" }]);
    expect(problemasDoMapeamento([{ indice: 0, coluna: "nome" }, { indice: 1, coluna: "nome" }], "ADICIONAR"))
      .toEqual([{ tipo: "repetida", coluna: "nome" }]);
  });
});
