import { describe, expect, it } from "vitest";

import { LARGURA_MAXIMA, LARGURA_MINIMA, lerLarguras, limitarLargura } from "./use-larguras-das-colunas";

describe("larguras das colunas", () => {
  it("fica dentro da faixa do banco", () => {
    expect(limitarLargura(10)).toBe(LARGURA_MINIMA);
    expect(limitarLargura(5000)).toBe(LARGURA_MAXIMA);
    expect(limitarLargura(120.4)).toBe(120);
  });

  it("ignora o que não for número e o JSON quebrado", () => {
    expect(lerLarguras('{"nome":300,"preco":"x","codigo":20}')).toEqual({ nome: 300, codigo: LARGURA_MINIMA });
    expect(lerLarguras("{quebrado")).toEqual({});
    expect(lerLarguras(null)).toEqual({});
    expect(lerLarguras("[1,2]")).toEqual({});
  });
});
