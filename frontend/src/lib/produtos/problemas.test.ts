import { describe, expect, it } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";

import { codigoDoCatalogo, errosDeCampo, mensagemDoProblema, produtoAtualDoConflito } from "./problemas";

const erro = (status: number, problema: Record<string, unknown>) => new ErroDeApi(status, problema, "falhou");

describe("problemas do catálogo", () => {
  it("lê o código sem o prefixo", () => {
    expect(codigoDoCatalogo(erro(409, { codigo: "CATALOGO_CONFLITO_DE_VERSAO" }))).toBe("CONFLITO_DE_VERSAO");
    expect(codigoDoCatalogo(erro(409, { codigo: "OUTRO" }))).toBeNull();
    expect(codigoDoCatalogo(new Error("x"))).toBeNull();
  });

  it("só o 409 com `atual` vira conflito", () => {
    const atual = { id: "p1", nome: "Camiseta", versao: 4 };
    expect(produtoAtualDoConflito(erro(409, { atual }))).toEqual(atual);
    expect(produtoAtualDoConflito(erro(422, { atual }))).toBeNull();
    expect(produtoAtualDoConflito(erro(409, {}))).toBeNull();
  });

  it("filtra os erros por campo malformados", () => {
    expect(errosDeCampo(erro(422, { erros: [{ campo: "preco", motivo: "NUMERO_INVALIDO" }, { campo: 3 }] })))
      .toEqual([{ campo: "preco", motivo: "NUMERO_INVALIDO" }]);
    expect(errosDeCampo(erro(422, {}))).toEqual([]);
  });

  it("usa o detail do servidor ou o texto padrão", () => {
    expect(mensagemDoProblema(erro(400, { detail: "Planilha vazia." }), "padrão")).toBe("Planilha vazia.");
    expect(mensagemDoProblema(new Error("rede"), "padrão")).toBe("padrão");
  });
});
