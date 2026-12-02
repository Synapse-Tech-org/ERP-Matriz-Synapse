import { describe, expect, it } from "vitest";

import { criarFonteDeDemonstracao } from "./demonstracao";
import { carregarFonteDeTelefonia } from "./porta";

const AGORA = new Date(2026, 11, 2, 14, 30);

describe("fonte de demonstração", () => {
  it("é carregada por import() dinâmico e se declara como demonstração", async () => {
    const fonte = await carregarFonteDeTelefonia();
    expect(fonte.modo).toBe("demonstracao");
    expect(fonte.simulaReproducao).toBe(true);
  });

  it("devolve uma URL de gravação nova a cada chamada", async () => {
    const fonte = criarFonteDeDemonstracao(() => AGORA);
    const primeira = await fonte.obterUrlDaGravacao("g1");
    const segunda = await fonte.obterUrlDaGravacao("g1");
    expect(primeira).not.toBe(segunda);
  });

  it("nenhuma ligação do log fica no futuro, mesmo em intervalo passado", async () => {
    const fonte = criarFonteDeDemonstracao(() => AGORA);
    for (const periodo of [{ tipo: "hoje" } as const, { tipo: "intervalo", de: "2026-10-01", ate: "2026-10-31" } as const]) {
      const { itens, total } = await fonte.listarChamadas(periodo, AGORA);
      expect(itens.length).toBeGreaterThan(0);
      expect(total).toBeGreaterThanOrEqual(itens.length);
      for (const chamada of itens) expect(new Date(chamada.inicio).getTime()).toBeLessThanOrEqual(AGORA.getTime());
    }
  });

  it("os totais por canal batem com a série e com recebidas + feitas", async () => {
    const fonte = criarFonteDeDemonstracao(() => AGORA);
    const painel = await fonte.obterPainel({ tipo: "7d" }, AGORA);
    const daSerie = painel.serie.pontos.reduce((t, p) => t + p.fixoAtendidas + p.fixoPerdidas + p.whatsappAtendidas + p.whatsappPerdidas, 0);
    const { fixo, whatsapp } = painel.metricas;
    expect(fixo.total + whatsapp.total).toBe(daSerie);
    for (const canal of [fixo, whatsapp]) {
      expect(canal.recebidas + canal.feitas).toBe(canal.total);
      expect(canal.atendidas + canal.perdidas).toBe(canal.recebidas);
    }
  });
});
