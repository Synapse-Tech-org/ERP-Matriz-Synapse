import { describe, expect, it } from "vitest";

import { mover, separarColunas } from "./ordem-das-colunas";
import type { ColunaDoProduto } from "./types";

const coluna = (id: string, ordem: number, extra: Partial<ColunaDoProduto> = {}): ColunaDoProduto => ({
  id, chave: id, rotulo: id, tipo: "TEXTO", opcoes: null, ordem, obrigatoria: false, pesquisavel: false,
  visivelParaIa: true, largura: null, ativa: true, fixa: false, origem: "MANUAL", versao: 0, ...extra,
});

describe("ordem das colunas", () => {
  it("fixas no topo, móveis por ordem e desativadas à parte", () => {
    const { fixas, moveis, inativas } = separarColunas([
      coluna("cor", 3), coluna("nome", 0, { fixa: true }), coluna("preco", 2), coluna("velha", 1, { ativa: false }),
    ]);
    expect(fixas.map(({ id }) => id)).toEqual(["nome"]);
    expect(moveis.map(({ id }) => id)).toEqual(["preco", "cor"]);
    expect(inativas.map(({ id }) => id)).toEqual(["velha"]);
  });

  it("move para o destino e ignora destino fora da lista", () => {
    expect(mover(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
    expect(mover(["a", "b", "c"], "a", 1)).toEqual(["b", "a", "c"]);
    expect(mover(["a", "b", "c"], "a", 5)).toEqual(["a", "b", "c"]);
    expect(mover(["a", "b", "c"], "z", 0)).toEqual(["a", "b", "c"]);
  });
});
