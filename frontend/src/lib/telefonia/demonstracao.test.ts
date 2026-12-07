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

describe("regras de gravação na demonstração (PR 4)", () => {
  it("começa no livre de antes e o softphone segue o que a Gestão salvar na sessão", async () => {
    const fonte = criarFonteDeDemonstracao(() => AGORA);
    expect((await fonte.obterSoftphone()).modoDeGravacao).toBe("livre");
    const padrao = await fonte.obterConfiguracaoDeGravacao();

    const salva = await fonte.salvarConfiguracaoDeGravacao({ ...padrao, gravarPorPadrao: false, atendentePodeGravar: false });
    expect(salva.persistida).toBe(false);
    expect((await fonte.obterSoftphone()).modoDeGravacao).toBe("desligada");
    expect((await fonte.obterConfiguracaoDeGravacao()).gravarPorPadrao).toBe(false);
  });

  it("a demonstração sai pela linha fixa: sem o fixo nos canais gravados, a janela não grava", async () => {
    const fonte = criarFonteDeDemonstracao(() => AGORA);
    const padrao = await fonte.obterConfiguracaoDeGravacao();
    await fonte.salvarConfiguracaoDeGravacao({ ...padrao, canais: { fixo: false, whatsapp: true } });
    expect((await fonte.obterSoftphone()).modoDeGravacao).toBe("desligada");
  });

  it("cada fonte começa do padrão: nada fica guardado fora da sessão", async () => {
    const primeira = criarFonteDeDemonstracao(() => AGORA);
    await primeira.salvarConfiguracaoDeGravacao({ ...(await primeira.obterConfiguracaoDeGravacao()), gravarPorPadrao: false });
    expect((await criarFonteDeDemonstracao(() => AGORA).obterSoftphone()).modoDeGravacao).toBe("livre");
  });
});
