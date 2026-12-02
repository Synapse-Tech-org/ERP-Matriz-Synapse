import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { criarFonteDeDemonstracao } from "./demonstracao";
import { criarControleDeDemonstracao, TEMPO_PARA_ATENDER_MS, TEMPO_PARA_DESISTIR_MS } from "./demonstracao-chamada";
import { calcularDeslocamento, DISTANCIA_DA_BORDA } from "./reservar-espaco";

describe("controle de chamada de demonstração", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 2, 10, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it("atende depois do toque e a ligação encerrada entra no log e nos Recentes da mesma sessão", async () => {
    const controle = criarControleDeDemonstracao();
    const eventos: string[] = [];
    controle.definirGravacao(true);
    controle.discar({ tipo: "cliente", nome: "Cliente da sessão", numero: "(61) 3033-9999", leadId: null }, (evento) => eventos.push(evento.tipo));
    vi.advanceTimersByTime(TEMPO_PARA_ATENDER_MS);
    expect(eventos).toEqual(["conectada"]);
    vi.advanceTimersByTime(65_000);
    controle.desligar();

    const fonte = criarFonteDeDemonstracao();
    const lista = await fonte.listarChamadas({ tipo: "hoje" }, new Date());
    const daSessao = lista.itens.find((chamada) => chamada.contato.nome === "Cliente da sessão");
    expect(daSessao).toMatchObject({ canal: "fixo", direcao: "feita", status: "atendida", duracaoSegundos: 65, temGravacao: true });
    expect(daSessao?.caminho.map((passo) => passo.evento)).toEqual(["discado_do_ramal", "cliente_atendeu", "encerrada_gravada"]);
    const recentes = await fonte.listarRecentes();
    expect(recentes[0]).toMatchObject({ nome: "Cliente da sessão", resultado: "feita" });
  });

  it("ramal offline: a central desiste e avisa 'não atendeu'", () => {
    const controle = criarControleDeDemonstracao();
    const eventos: string[] = [];
    controle.discar({ tipo: "ramal", nome: "Nayara Lima", ramal: "23" }, (evento) => eventos.push(evento.tipo));
    vi.advanceTimersByTime(TEMPO_PARA_ATENDER_MS);
    expect(eventos).toEqual([]);
    vi.advanceTimersByTime(TEMPO_PARA_DESISTIR_MS - TEMPO_PARA_ATENDER_MS);
    expect(eventos).toEqual(["nao_atendeu"]);
  });

  it("não faz nenhuma requisição de rede", () => {
    const rede = vi.spyOn(globalThis, "fetch");
    const controle = criarControleDeDemonstracao();
    controle.discar({ tipo: "ramal", nome: "Paula Mendes", ramal: "21" }, () => undefined);
    controle.definirMudo(true);
    controle.enviarDtmf("123");
    vi.advanceTimersByTime(TEMPO_PARA_ATENDER_MS);
    controle.transferir("22", "direta");
    expect(rede).not.toHaveBeenCalled();
    rede.mockRestore();
  });
});

describe("onde a janela pousa", () => {
  const tela = { largura: 1440, altura: 900 };
  const retangulo = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width });

  it("sem obstáculos fica no canto, a 28 px das bordas", () => {
    expect(calcularDeslocamento([], tela, 380)).toEqual({ direita: DISTANCIA_DA_BORDA, baixo: DISTANCIA_DA_BORDA });
  });

  it("sobe acima do composer que está embaixo dela e recua da ficha à direita", () => {
    const composer = { lado: "abaixo" as const, retangulo: retangulo(400, 780, 1040, 120) };
    expect(calcularDeslocamento([composer], tela, 380).baixo).toBe(900 - 780 + 16);
    const ficha = { lado: "direita" as const, retangulo: retangulo(1088, 0, 352, 900) };
    expect(calcularDeslocamento([ficha], tela, 380).direita).toBe(1440 - 1088 + 16);
  });

  it("ignora o que está escondido ou fora da faixa horizontal da janela", () => {
    const escondido = { lado: "abaixo" as const, retangulo: retangulo(0, 0, 0, 0) };
    const aEsquerda = { lado: "abaixo" as const, retangulo: retangulo(0, 780, 500, 120) };
    expect(calcularDeslocamento([escondido, aEsquerda], tela, 380)).toEqual({ direita: DISTANCIA_DA_BORDA, baixo: DISTANCIA_DA_BORDA });
  });
});
