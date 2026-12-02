import { describe, expect, it } from "vitest";

import {
  chaveDoPeriodo,
  diasNoIntervalo,
  janelaDoPeriodo,
  periodoDaUrl,
  periodoParaUrl,
  unidadeDoPeriodo,
} from "./periodo";

const HOJE = new Date(2026, 11, 2, 14, 30);

describe("janelaDoPeriodo", () => {
  it("hoje é um dia só", () => {
    expect(janelaDoPeriodo({ tipo: "hoje" }, HOJE)).toEqual({ de: "2026-12-02", ate: "2026-12-02" });
  });

  it("7 e 30 dias são janelas corridas terminando hoje, contando hoje", () => {
    expect(janelaDoPeriodo({ tipo: "7d" }, HOJE)).toEqual({ de: "2026-11-26", ate: "2026-12-02" });
    expect(janelaDoPeriodo({ tipo: "30d" }, HOJE)).toEqual({ de: "2026-11-03", ate: "2026-12-02" });
  });

  it("ano vai de 1º de janeiro até hoje", () => {
    expect(janelaDoPeriodo({ tipo: "ano" }, HOJE)).toEqual({ de: "2026-01-01", ate: "2026-12-02" });
  });

  it("intervalo invertido é normalizado", () => {
    expect(janelaDoPeriodo({ tipo: "intervalo", de: "2026-11-20", ate: "2026-11-01" }, HOJE))
      .toEqual({ de: "2026-11-01", ate: "2026-11-20" });
  });
});

describe("unidadeDoPeriodo", () => {
  it("hoje agrupa por hora, ano por mês e 7/30 dias por dia", () => {
    expect(unidadeDoPeriodo({ tipo: "hoje" }, HOJE)).toBe("hora");
    expect(unidadeDoPeriodo({ tipo: "ano" }, HOJE)).toBe("mes");
    expect(unidadeDoPeriodo({ tipo: "7d" }, HOJE)).toBe("dia");
    expect(unidadeDoPeriodo({ tipo: "30d" }, HOJE)).toBe("dia");
  });

  it("intervalo acima de 62 dias passa a agrupar por mês", () => {
    expect(unidadeDoPeriodo({ tipo: "intervalo", de: "2026-10-01", ate: "2026-12-01" }, HOJE)).toBe("dia");
    expect(unidadeDoPeriodo({ tipo: "intervalo", de: "2026-09-01", ate: "2026-12-01" }, HOJE)).toBe("mes");
  });
});

describe("periodo na URL", () => {
  it("ida e volta preservam o período", () => {
    const intervalo = { tipo: "intervalo", de: "2026-11-01", ate: "2026-11-15" } as const;
    expect(periodoDaUrl(periodoParaUrl(intervalo))).toEqual(intervalo);
    expect(periodoDaUrl(periodoParaUrl({ tipo: "30d" }))).toEqual({ tipo: "30d" });
    expect(periodoParaUrl({ tipo: "hoje" })).toBeNull();
  });

  it("valor inválido cai em hoje", () => {
    expect(periodoDaUrl(null)).toEqual({ tipo: "hoje" });
    expect(periodoDaUrl("semana")).toEqual({ tipo: "hoje" });
    expect(periodoDaUrl("2026-11-01")).toEqual({ tipo: "hoje" });
  });

  it("intervalo invertido na URL é normalizado", () => {
    expect(periodoDaUrl("2026-11-15_2026-11-01")).toEqual({ tipo: "intervalo", de: "2026-11-01", ate: "2026-11-15" });
  });
});

describe("auxiliares", () => {
  it("conta as duas pontas do intervalo", () => {
    expect(diasNoIntervalo("2026-11-01", "2026-11-01")).toBe(1);
    expect(diasNoIntervalo("2026-11-01", "2026-11-30")).toBe(30);
  });

  it("a chave do cache distingue intervalos diferentes", () => {
    expect(chaveDoPeriodo({ tipo: "intervalo", de: "2026-11-01", ate: "2026-11-02" }))
      .not.toBe(chaveDoPeriodo({ tipo: "intervalo", de: "2026-11-01", ate: "2026-11-03" }));
  });
});
