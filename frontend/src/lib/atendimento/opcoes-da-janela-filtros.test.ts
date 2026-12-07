import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

import { TextosSchema } from "@/lib/config/schema";

import { opcoesDaJanelaDeFiltros, type EntradaDaJanela } from "./opcoes-da-janela-filtros";
import type { ContagensOperacionais, LinhaOperacional } from "./painel-operacional";

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8")));
const j = textos.atendimentos.janelaFiltros;

const contagens = (parcial: Partial<ContagensOperacionais>): ContagensOperacionais => ({
  novasMensagens: 0, novasConversas: 0, ativos: 0, pendentes: 0, semResposta: 0, finalizados: 0, emAberto: 0, potenciais: 0,
  esperaDesde: null, ...parcial,
});
const ana: LinhaOperacional = { atendenteId: "ana", nome: "Ana Sintética", fotoUrl: null, papel: "ATENDENTE", presenca: "ONLINE",
  entrada: false, elegivel: true, contagens: contagens({ emAberto: 4 }) };
const fila: LinhaOperacional = { atendenteId: null, nome: null, fotoUrl: null, papel: null, presenca: null,
  entrada: true, elegivel: false, contagens: contagens({ emAberto: 2 }) };

const novasAcoes = () => ({ recorte: vi.fn(), sinal: vi.fn(), atendente: vi.fn(), entrada: vi.fn() });

function entrada(parcial: Partial<EntradaDaJanela> = {}): EntradaDaJanela {
  return {
    textos, operacional: true, filtro: null,
    totais: contagens({ novasConversas: 3, semResposta: 1, ativos: 4, potenciais: 2 }), limiteMinutos: 20,
    equipe: [ana, fila], visao: "TODOS", abas: ["TODOS", "ATIVOS", "PENDENTES", "POTENCIAIS"],
    contagensLegadas: undefined, atendentesLegados: [], atendenteLegadoAtivo: null,
    acoes: novasAcoes(),
    ...parcial,
  };
}

describe("opcoesDaJanelaDeFiltros", () => {
  it("com o painel operacional, mapeia a Situação para os sinais e recortes que o servidor já filtra", () => {
    const { situacoes } = opcoesDaJanelaDeFiltros(entrada());
    expect(situacoes.map((s) => [s.rotulo, s.contagem, s.indisponivel])).toEqual([
      [textos.painelOperacional.novas, 3, undefined],
      [textos.painelOperacional.semResposta.replace("{minutos}", "20"), 1, undefined],
      [j.emIa, 2, undefined],
      [j.humano, 4, undefined],
      [j.esquecidos, undefined, j.semSuporte],
      [j.novosHoje, undefined, j.semSuporte],
    ]);
  });

  it("escolher liga o filtro; escolher de novo o mesmo filtro desliga", () => {
    const acoes = novasAcoes();
    opcoesDaJanelaDeFiltros(entrada({ acoes })).situacoes[0].aoEscolher();
    expect(acoes.sinal).toHaveBeenCalledWith("NOVAS");

    const ativo = opcoesDaJanelaDeFiltros(entrada({ acoes, filtro: { recorte: "POTENCIAIS", sinal: "NOVAS" } }));
    expect(ativo.situacoes[0].ativo).toBe(true);
    expect(ativo.situacoes[2].ativo).toBe(true);
    ativo.situacoes[0].aoEscolher();
    ativo.situacoes[2].aoEscolher();
    expect(acoes.sinal).toHaveBeenLastCalledWith(null);
    expect(acoes.recorte).toHaveBeenLastCalledWith(null);
  });

  it("itens sem suporte no servidor não disparam nada", () => {
    const acoes = novasAcoes();
    const { situacoes } = opcoesDaJanelaDeFiltros(entrada({ acoes }));
    situacoes[4].aoEscolher();
    situacoes[5].aoEscolher();
    expect(Object.values(acoes).every((fn) => fn.mock.calls.length === 0)).toBe(true);
  });

  it("lista a Fila de entrada e a equipe com o total em aberto; a fila liga o filtro `entrada`", () => {
    const acoes = novasAcoes();
    const { atendentes } = opcoesDaJanelaDeFiltros(entrada({ acoes, filtro: { atendenteId: "ana" } }));
    expect(atendentes.map((a) => [a.rotulo, a.contagem, a.ativo])).toEqual([
      [textos.painelOperacional.entrada, 2, false],
      ["Ana Sintética", 4, true],
    ]);
    atendentes[0].aoEscolher();
    atendentes[1].aoEscolher();
    expect(acoes.entrada).toHaveBeenCalledWith(true);
    expect(acoes.atendente).toHaveBeenCalledWith(null, "Ana Sintética");
  });

  it("sem o painel, sinais e Fila de entrada ficam desabilitados com o motivo e os recortes seguem as abas do perfil", () => {
    const { situacoes, atendentes } = opcoesDaJanelaDeFiltros(entrada({
      operacional: false, totais: null, limiteMinutos: undefined, equipe: [],
      visao: "ATIVOS", abas: ["ATIVOS"], contagensLegadas: { ATIVOS: 5 },
      atendentesLegados: [["bruno", "Bruno Almeida"]], atendenteLegadoAtivo: "bruno",
    }));
    expect(situacoes.map((s) => [s.rotulo, s.contagem, s.indisponivel, s.ativo])).toEqual([
      [textos.painelOperacional.novas, undefined, j.semPainel, false],
      [j.semRespostaGenerico, undefined, j.semPainel, false],
      [j.emIa, undefined, j.semPerfil, false],
      [j.humano, 5, undefined, true],
      [j.esquecidos, undefined, j.semSuporte, false],
      [j.novosHoje, undefined, j.semSuporte, false],
    ]);
    expect(atendentes.map((a) => [a.rotulo, a.indisponivel, a.ativo])).toEqual([
      [textos.painelOperacional.entrada, j.semPainel, false],
      ["Bruno Almeida", undefined, true],
    ]);
  });
});
