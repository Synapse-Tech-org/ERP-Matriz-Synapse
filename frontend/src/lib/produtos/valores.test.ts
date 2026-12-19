import { describe, expect, it } from "vitest";

import { apresentar, centavosDigitados, ehUrl, lerNumero, motivoLocal } from "./valores";

describe("lerNumero", () => {
  it.each([
    ["1.234,56", 1234.56],
    ["1234.56", 1234.56],
    ["R$ 12,90", 12.9],
    ["-3", -3],
    ["1.234.567", 1234567],
  ])("lê %s", (texto, esperado) => {
    expect(lerNumero(texto)).toBe(esperado);
  });

  it("vazio é null e texto qualquer é NaN", () => {
    expect(lerNumero("  ")).toBeNull();
    expect(lerNumero("doze")).toBeNaN();
  });
});

describe("valores", () => {
  it("máscara de moeda trata os dígitos como centavos", () => {
    expect(centavosDigitados("1290")).toBe(12.9);
    expect(centavosDigitados("")).toBeNull();
  });

  it("aceita só http e https", () => {
    expect(ehUrl("https://loja.com/p/1")).toBe(true);
    expect(ehUrl("javascript:alert(1)")).toBe(false);
    expect(ehUrl("loja.com")).toBe(false);
  });

  it("apresenta moeda em reais e vazio como texto vazio", () => {
    expect(apresentar("MOEDA", 12.9).replace(/\s/g, " ")).toBe("R$ 12,90");
    expect(apresentar("TEXTO", "  ")).toBe("");
  });
});

describe("motivoLocal", () => {
  const coluna = { tipo: "TEXTO" as const, obrigatoria: false, opcoes: null };

  it("obrigatória vazia", () => {
    expect(motivoLocal({ ...coluna, obrigatoria: true }, "")).toBe("OBRIGATORIO");
    expect(motivoLocal(coluna, "")).toBeNull();
  });

  it("número, link e opção de lista", () => {
    expect(motivoLocal({ ...coluna, tipo: "MOEDA" }, Number.NaN)).toBe("NUMERO_INVALIDO");
    expect(motivoLocal({ ...coluna, tipo: "URL" }, "ftp://x")).toBe("URL_INVALIDA");
    expect(motivoLocal({ ...coluna, tipo: "LISTA", opcoes: ["P", "M"] }, "G")).toBe("OPCAO_INVALIDA");
    expect(motivoLocal({ ...coluna, tipo: "LISTA", opcoes: ["P", "M"] }, "M")).toBeNull();
  });
});
