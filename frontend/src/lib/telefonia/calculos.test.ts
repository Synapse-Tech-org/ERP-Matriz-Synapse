import { describe, expect, it } from "vitest";

import {
  contarPorStatus,
  filtrarChamadas,
  indiceDoPico,
  melhorDaLinha,
  ordenarAtendentes,
  resumirOcupacao,
  somarCanais,
  taxaDeAtendimento,
} from "./calculos";
import type { Chamada, DesempenhoDoAtendente, MetricasDoCanal, OcupacaoDasLinhas, PontoDaSerie } from "./tipos";

function metricas(parcial: Partial<MetricasDoCanal>): MetricasDoCanal {
  return {
    total: 0, recebidas: 0, feitas: 0, atendidas: 0, perdidas: 0,
    conversaMediaSegundos: 0, esperaMediaSegundos: 0, gravadas: 0, videos: null,
    ...parcial,
  };
}

function chamada(parcial: Partial<Chamada> & Pick<Chamada, "id">): Chamada {
  return {
    canal: "fixo",
    direcao: "recebida",
    contato: { nome: "Cliente", numero: "(61) 3000-0000", ehLead: false, atendimentoId: null },
    atendente: null,
    ramal: null,
    grupoDeToque: null,
    inicio: "2026-12-02T12:00:00Z",
    esperaSegundos: 0,
    duracaoSegundos: 0,
    status: "atendida",
    temGravacao: false,
    video: false,
    caminho: [],
    identificacao: { origem: "fspbx", idDaChamada: "x", detalhe: "NORMAL_CLEARING" },
    ...parcial,
  };
}

describe("somarCanais", () => {
  it("soma contagens e pondera as médias", () => {
    const soma = somarCanais(
      metricas({ total: 10, recebidas: 8, atendidas: 6, conversaMediaSegundos: 100, esperaMediaSegundos: 10 }),
      metricas({ total: 20, recebidas: 12, atendidas: 2, conversaMediaSegundos: 300, esperaMediaSegundos: 30 }),
    );
    expect(soma.total).toBe(30);
    expect(soma.atendidas).toBe(8);
    expect(soma.conversaMediaSegundos).toBe(150); // (100·6 + 300·2) / 8
    expect(soma.esperaMediaSegundos).toBe(22); // (10·8 + 30·12) / 20
  });

  it("sem atendidas a média é zero, não NaN", () => {
    expect(somarCanais(metricas({}), metricas({})).conversaMediaSegundos).toBe(0);
    expect(taxaDeAtendimento(metricas({}))).toBe(0);
  });
});

describe("melhorDaLinha", () => {
  it("respeita o sentido do critério e o empate", () => {
    expect(melhorDaLinha(10, 5, true)).toBe("fixo");
    expect(melhorDaLinha(10, 5, false)).toBe("whatsapp");
    expect(melhorDaLinha(5, 5, true)).toBeNull();
    expect(melhorDaLinha(10, 5, null)).toBeNull();
  });
});

describe("resumirOcupacao", () => {
  const base: OcupacaoDasLinhas = {
    capacidade: 4,
    horas: [{ hora: 9, pico: 4, bloqueios: 2 }, { hora: 10, pico: 2, bloqueios: 0 }],
    percentualDoExpedienteLotado: 0,
    ocupacaoMediaPercentual: 40,
    linhasMediasEmUso: 1.5,
  };

  it("bloqueio alto sobre as recebidas no fixo vira nível alto e lista as horas lotadas", () => {
    const resumo = resumirOcupacao(base, 50);
    expect(resumo.bloqueios).toBe(2);
    expect(resumo.percentualBloqueado).toBe(4);
    expect(resumo.nivel).toBe("alto");
    expect(resumo.horasLotadas).toEqual([9]);
  });

  it("sem bloqueio nem expediente lotado o nível é baixo", () => {
    expect(resumirOcupacao({ ...base, horas: [{ hora: 9, pico: 1, bloqueios: 0 }] }, 50).nivel).toBe("baixo");
  });

  it("sem recebidas não divide por zero", () => {
    expect(resumirOcupacao(base, 0).percentualBloqueado).toBe(0);
  });
});

describe("ordenarAtendentes", () => {
  const lista: DesempenhoDoAtendente[] = [
    { id: "a", nome: "Ana", ramal: "20", fixo: 5, whatsapp: 5, perdidas: 1, faladoSegundos: 600 },
    { id: "b", nome: "Bia", ramal: "21", fixo: 2, whatsapp: 1, perdidas: 4, faladoSegundos: 900 },
  ];

  it("ordena do maior para o menor pelo critério e não muta a lista", () => {
    expect(ordenarAtendentes(lista, "atendidas").map((a) => a.id)).toEqual(["a", "b"]);
    expect(ordenarAtendentes(lista, "perdidas").map((a) => a.id)).toEqual(["b", "a"]);
    expect(ordenarAtendentes(lista, "media").map((a) => a.id)).toEqual(["b", "a"]);
    expect(lista[0].id).toBe("a");
  });
});

describe("filtros do log", () => {
  const chamadas = [
    chamada({ id: "1", canal: "fixo", status: "atendida", atendente: "Rafael Alves", temGravacao: true }),
    chamada({ id: "2", canal: "whatsapp", status: "perdida" }),
    chamada({ id: "3", canal: "whatsapp", status: "caixa_postal", contato: { nome: "Vidraçaria", numero: null, ehLead: true, atendimentoId: null } }),
    chamada({ id: "4", canal: "interno", status: "interna_nao_atendida" }),
  ];

  it("filtra por canal, gravação e busca sem diferenciar maiúsculas", () => {
    expect(filtrarChamadas(chamadas, { busca: "", canal: "whatsapp", soComGravacao: false }).map((c) => c.id)).toEqual(["2", "3"]);
    expect(filtrarChamadas(chamadas, { busca: "", canal: "todos", soComGravacao: true }).map((c) => c.id)).toEqual(["1"]);
    expect(filtrarChamadas(chamadas, { busca: "rafael", canal: "todos", soComGravacao: false }).map((c) => c.id)).toEqual(["1"]);
    expect(filtrarChamadas(chamadas, { busca: "VIDRA", canal: "todos", soComGravacao: false }).map((c) => c.id)).toEqual(["3"]);
  });

  it("conta por grupo de status para o segmentado", () => {
    expect(contarPorStatus(chamadas)).toEqual({ todas: 4, atendidas: 1, perdidas: 2, caixa: 1 });
  });
});

describe("indiceDoPico", () => {
  it("acha o ponto mais cheio e o empate fica com o primeiro", () => {
    const ponto = (n: number): PontoDaSerie => ({ inicio: "2026-12-02T09", fixoAtendidas: n, fixoPerdidas: 0, whatsappAtendidas: 0, whatsappPerdidas: 0 });
    expect(indiceDoPico([ponto(1), ponto(5), ponto(5), ponto(2)])).toBe(1);
  });
});
