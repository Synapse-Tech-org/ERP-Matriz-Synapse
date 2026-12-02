import { describe, expect, it } from "vitest";

import { TEXTOS_TELEFONIA } from "@/lib/config/schema-telefonia";

import { formatarDuracao, formatarIdade, formatarPercentual, formatarVariacao, minutosDesde, percentual } from "./formatacao";

const M = TEXTOS_TELEFONIA.formatos;

describe("formatarDuracao", () => {
  it("segue as faixas do mockup: segundos, minutos e horas", () => {
    expect(formatarDuracao(42, M)).toBe("42s");
    expect(formatarDuracao(312, M)).toBe("5m 12s");
    expect(formatarDuracao(65, M)).toBe("1m 05s");
    expect(formatarDuracao(3720, M)).toBe("1h 02m");
  });

  it("nunca mostra valor negativo", () => {
    expect(formatarDuracao(-5, M)).toBe("0s");
  });
});

describe("formatarVariacao", () => {
  it("usa + e o menos tipográfico", () => {
    expect(formatarVariacao(12, "percentual", M)).toBe("+12%");
    expect(formatarVariacao(3.1, "pontos", M)).toBe("+3,1 pp");
    expect(formatarVariacao(-4, "quantidade", M)).toBe("−4");
    expect(formatarVariacao(-2, "segundos", M)).toBe("−2s");
    expect(formatarVariacao(0, "quantidade", M)).toBe("0");
  });
});

describe("formatarIdade", () => {
  it("minutos, horas cheias e horas com minutos", () => {
    expect(formatarIdade(6, M)).toBe("há 6 min");
    expect(formatarIdade(60, M)).toBe("há 1h");
    expect(formatarIdade(121, M)).toBe("há 2h01");
  });

  it("conta os minutos a partir de um ISO", () => {
    const agora = new Date("2026-12-02T15:00:00Z");
    expect(minutosDesde("2026-12-02T14:30:00Z", agora)).toBe(30);
  });
});

describe("percentual", () => {
  it("uma casa e sem divisão por zero", () => {
    expect(percentual(116, 142)).toBe(81.7);
    expect(percentual(3, 0)).toBe(0);
    expect(formatarPercentual(81.7, M)).toBe("81,7%");
  });
});
