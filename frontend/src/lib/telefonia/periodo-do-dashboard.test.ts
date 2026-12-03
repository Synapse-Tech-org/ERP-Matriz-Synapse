import { describe, expect, it } from "vitest";

import { criarFonteDeDemonstracao } from "./demonstracao";
import { chaveDoPeriodo, janelasDoPeriodo, unidadeDoPeriodo, type Periodo } from "./periodo";
import { periodoDoDashboard } from "./periodo-do-dashboard";

const HOJE = new Date(2026, 11, 2, 14, 30); // 2 de dezembro de 2026
const semRecorte = { inicio: null, fim: null };

describe("periodoDoDashboard", () => {
  it("meses vão como lista, sem virar intervalo contínuo", () => {
    expect(periodoDoDashboard({ ano: 2026, meses: [3, 1], ...semRecorte }, HOJE)).toEqual({ tipo: "meses", ano: 2026, meses: [3, 1] });
  });

  it("recorte por dias tem precedência sobre os meses", () => {
    expect(periodoDoDashboard({ ano: 2026, meses: [11], inicio: "2026-11-10", fim: "2026-11-20" }, HOJE))
      .toEqual({ tipo: "intervalo", de: "2026-11-10", ate: "2026-11-20" });
  });

  it("o atalho Hoje do Dashboard vira o período hoje da Telefonia", () => {
    expect(periodoDoDashboard({ ano: 2026, meses: [12], inicio: "2026-12-02", fim: "2026-12-02" }, HOJE)).toEqual({ tipo: "hoje" });
  });
});

describe("período por lista de meses", () => {
  it("janeiro e março são duas janelas, sem fevereiro", () => {
    expect(janelasDoPeriodo({ tipo: "meses", ano: 2026, meses: [3, 1, 3] }, HOJE)).toEqual([
      { de: "2026-01-01", ate: "2026-01-31" },
      { de: "2026-03-01", ate: "2026-03-31" },
    ]);
  });

  it("o mês corrente para em hoje e mês futuro não tem janela", () => {
    expect(janelasDoPeriodo({ tipo: "meses", ano: 2026, meses: [11, 12] }, HOJE)).toEqual([
      { de: "2026-11-01", ate: "2026-11-30" },
      { de: "2026-12-01", ate: "2026-12-02" },
    ]);
    expect(janelasDoPeriodo({ tipo: "meses", ano: 2027, meses: [1] }, HOJE)).toEqual([]);
  });

  it("a unidade conta só os dias selecionados e a chave não depende da ordem", () => {
    expect(unidadeDoPeriodo({ tipo: "meses", ano: 2026, meses: [1, 3] }, HOJE)).toBe("dia");
    expect(unidadeDoPeriodo({ tipo: "meses", ano: 2026, meses: [1, 3, 5] }, HOJE)).toBe("mes");
    expect(chaveDoPeriodo({ tipo: "meses", ano: 2026, meses: [3, 1] })).toBe(chaveDoPeriodo({ tipo: "meses", ano: 2026, meses: [1, 3] }));
    expect(chaveDoPeriodo({ tipo: "meses", ano: 2026, meses: [1, 3] })).not.toBe(chaveDoPeriodo({ tipo: "meses", ano: 2025, meses: [1, 3] }));
  });
});

describe("demonstração com meses salteados", () => {
  const fonte = criarFonteDeDemonstracao(() => HOJE);
  const totalDe = async (periodo: Periodo) => {
    const { fixo, whatsapp } = (await fonte.obterPainel(periodo, HOJE)).metricas;
    return fixo.total + whatsapp.total;
  };
  const doMes = (...meses: number[]): Periodo => ({ tipo: "meses", ano: 2026, meses });

  it("janeiro + março soma só os dois, sem fevereiro", async () => {
    const [janeiro, fevereiro, marco] = [await totalDe(doMes(1)), await totalDe(doMes(2)), await totalDe(doMes(3))];
    expect(fevereiro).toBeGreaterThan(0);
    expect(await totalDe(doMes(1, 3))).toBe(janeiro + marco);
    expect(await totalDe({ tipo: "intervalo", de: "2026-01-01", ate: "2026-03-31" })).toBe(janeiro + fevereiro + marco);
    const { serie } = await fonte.obterPainel(doMes(1, 3), HOJE);
    expect(serie.pontos.some((ponto) => ponto.inicio.startsWith("2026-02"))).toBe(false);
  });

  it("meses seguidos dão o mesmo total do intervalo", async () => {
    expect(await totalDe(doMes(1, 2, 3))).toBe(await totalDe({ tipo: "intervalo", de: "2026-01-01", ate: "2026-03-31" }));
  });

  it("seleção toda no futuro não inventa ligação", async () => {
    expect(await totalDe({ tipo: "meses", ano: 2027, meses: [1] })).toBe(0);
  });
});
