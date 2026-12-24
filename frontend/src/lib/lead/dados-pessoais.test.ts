import { describe, expect, it } from "vitest";

import {
  cpfValido,
  emailValido,
  formatarDataCivil,
  idadeEmAnos,
  mascararCpf,
  somenteDigitosDoCpf,
} from "./dados-pessoais";

describe("cpf", () => {
  it("aceita CPF com dígitos verificadores certos, com ou sem máscara", () => {
    expect(cpfValido("52998224725")).toBe(true);
    expect(cpfValido("529.982.247-25")).toBe(true);
  });

  it.each(["52998224724", "11111111111", "123", "", "529982247250"])("recusa %s", (valor) => {
    expect(cpfValido(valor)).toBe(false);
  });

  it("mascara enquanto digita e nunca passa de 11 dígitos", () => {
    expect(mascararCpf("5299")).toBe("529.9");
    expect(mascararCpf("529982247")).toBe("529.982.247");
    expect(mascararCpf("52998224725999")).toBe("529.982.247-25");
    expect(somenteDigitosDoCpf("529.982.247-25")).toBe("52998224725");
  });
});

describe("e-mail", () => {
  it.each(["ana@exemplo.com", "a.b+c@sub.dominio.br"])("aceita %s", (valor) => {
    expect(emailValido(valor)).toBe(true);
  });

  it.each(["ana", "ana@", "@exemplo.com", "ana@exemplo", "a na@exemplo.com", "a@@exemplo.com"])(
    "recusa %s",
    (valor) => {
      expect(emailValido(valor)).toBe(false);
    },
  );
});

describe("data civil", () => {
  it("formata sem deslocar o dia pelo fuso", () => {
    expect(formatarDataCivil("1990-05-21T00:00:00Z")).toBe("21/05/1990");
    expect(formatarDataCivil("1990-05-21")).toBe("21/05/1990");
  });

  it.each([null, "", "1990-02-31", "quinta-feira", 7])("ignora %s", (valor) => {
    expect(formatarDataCivil(valor)).toBeNull();
  });

  it("calcula a idade antes, no dia e depois do aniversário", () => {
    expect(idadeEmAnos("1990-05-21", "2026-05-20")).toBe(35);
    expect(idadeEmAnos("1990-05-21", "2026-05-21")).toBe(36);
    expect(idadeEmAnos("1990-05-21T00:00:00Z", "2026-12-16")).toBe(36);
  });

  it("não inventa idade para data futura ou inválida", () => {
    expect(idadeEmAnos("2030-01-01", "2026-12-16")).toBeNull();
    expect(idadeEmAnos("abc", "2026-12-16")).toBeNull();
  });
});
