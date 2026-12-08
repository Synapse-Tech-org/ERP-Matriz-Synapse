import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AvisoDeChamadaRecebida, ControleDeChamada, EventoDaChamada } from "./controle-de-chamada";
import { alvoDaChamadaRecebida, useJanelaDeLigacao } from "./janela-de-ligacao";
import type { AlvoDaLigacao } from "./tipos";

const LEAD: AlvoDaLigacao = { nome: "Lead Sintético", numero: "(61) 99876-1234", canal: "fixo", ramal: null, ehLead: true, leadId: "lead-1" };

/** Controle real de mentira: guarda o ouvinte de cada chamada para o teste emitir os eventos. */
function criarControleReal() {
  let aoMudar: ((evento: EventoDaChamada) => void) | null = null;
  const controle = {
    modo: "real" as const,
    discar: vi.fn((_destino: unknown, callback: (evento: EventoDaChamada) => void) => { aoMudar = callback; }),
    desligar: vi.fn(),
    definirMudo: vi.fn(),
    definirEspera: vi.fn(),
    enviarDtmf: vi.fn(),
    transferir: vi.fn(),
    definirGravacao: vi.fn(),
    atender: vi.fn((callback: (evento: EventoDaChamada) => void) => { aoMudar = callback; }),
    recusar: vi.fn(),
  } satisfies ControleDeChamada;
  return { controle, emitir: (evento: EventoDaChamada) => aoMudar?.(evento) };
}

const loja = () => useJanelaDeLigacao.getState();
const tocando = (numero: string, nome: string | null = null): AvisoDeChamadaRecebida => ({ tipo: "tocando", numero, nome });

beforeEach(() => {
  useJanelaDeLigacao.setState(useJanelaDeLigacao.getInitialState(), true);
});

describe("quem está ligando", () => {
  it("até 6 dígitos é ramal de colega", () => {
    expect(alvoDaChamadaRecebida("204", null)).toMatchObject({ canal: "interno", ramal: "204", nome: "204" });
    expect(alvoDaChamadaRecebida("204", "Colega")).toMatchObject({ nome: "Colega" });
  });

  it("mais que 6 dígitos é número de fora", () => {
    expect(alvoDaChamadaRecebida("+5561998761234", null)).toMatchObject({ canal: "fixo", numero: "+5561998761234", ramal: null, ehLead: false });
  });
});

describe("chamada recebida", () => {
  it("abre a janela na fase recebendo", () => {
    loja().receber(tocando("61998761234", "Central"));
    expect(loja().aberta).toBe(true);
    expect(loja().tela).toBe("chamada");
    expect(loja().chamada).toMatchObject({ fase: "recebendo", alvo: { nome: "Central", numero: "61998761234" } });
  });

  it("atender passa o ouvinte ao controle e conecta no evento", () => {
    const { controle, emitir } = criarControleReal();
    loja().definirControle(controle);
    loja().receber(tocando("61998761234"));
    loja().atender();
    expect(controle.atender).toHaveBeenCalledOnce();
    emitir({ tipo: "conectada" });
    expect(loja().chamada?.fase).toBe("conectada");
  });

  it("recusar avisa o controle e fecha a janela sem tela de fim", () => {
    const { controle } = criarControleReal();
    loja().definirControle(controle);
    loja().receber(tocando("61998761234"));
    loja().recusar();
    expect(controle.recusar).toHaveBeenCalledOnce();
    expect(loja().chamada).toBeNull();
    expect(loja().aberta).toBe(false);
    expect(loja().fim).toBeNull();
  });

  it("desligar enquanto toca é recusar", () => {
    const { controle } = criarControleReal();
    loja().definirControle(controle);
    loja().receber(tocando("61998761234"));
    loja().desligar();
    expect(controle.recusar).toHaveBeenCalledOnce();
    expect(controle.desligar).not.toHaveBeenCalled();
  });

  it("cancelada pelo outro lado antes de atender vira perdida", () => {
    loja().receber(tocando("61998761234"));
    loja().receber({ tipo: "cancelada" });
    expect(loja().tela).toBe("fim");
    expect(loja().fim?.resultado).toBe("perdida");
  });

  it("cancelada depois de atendida não mexe na chamada", () => {
    const { controle, emitir } = criarControleReal();
    loja().definirControle(controle);
    loja().receber(tocando("61998761234"));
    loja().atender();
    emitir({ tipo: "conectada" });
    loja().receber({ tipo: "cancelada" });
    expect(loja().chamada?.fase).toBe("conectada");
  });

  it("um segundo toque com chamada em curso só avisa", () => {
    loja().receber(tocando("61998761234"));
    loja().receber({ tipo: "segunda_chamada", numero: "61911112222" });
    expect(loja().segundaChamada).toBe("61911112222");
    expect(loja().chamada?.alvo.numero).toBe("61998761234");
    loja().dispensarSegundaChamada();
    expect(loja().segundaChamada).toBeNull();
  });

  it("toque novo com chamada em curso não troca quem está na linha", () => {
    loja().receber(tocando("61998761234"));
    loja().receber(tocando("61911112222"));
    expect(loja().chamada?.alvo.numero).toBe("61998761234");
  });

  it("identificar o chamador troca o alvo só enquanto toca", () => {
    const { controle, emitir } = criarControleReal();
    loja().definirControle(controle);
    loja().receber(tocando("61998761234"));
    loja().identificarChamador(LEAD);
    expect(loja().chamada?.alvo).toEqual(LEAD);

    loja().atender();
    emitir({ tipo: "conectada" });
    loja().identificarChamador({ ...LEAD, nome: "Outro" });
    expect(loja().chamada?.alvo.nome).toBe(LEAD.nome);
  });
});

describe("eventos do softphone real", () => {
  function ligar() {
    const criado = criarControleReal();
    loja().definirControle(criado.controle);
    loja().ligar(LEAD);
    return criado;
  }

  it("o outro lado desliga: encerrada", () => {
    const { emitir } = ligar();
    emitir({ tipo: "conectada" });
    emitir({ tipo: "encerrada_pelo_outro_lado" });
    expect(loja().fim?.resultado).toBe("encerrada");
  });

  it("falha com motivo", () => {
    const { emitir } = ligar();
    emitir({ tipo: "falhou", motivo: "sem_microfone" });
    expect(loja().fim).toMatchObject({ resultado: "falhou", motivoDaFalha: "sem_microfone" });
  });

  it("espera do outro lado liga e desliga o aviso", () => {
    const { emitir } = ligar();
    emitir({ tipo: "conectada" });
    emitir({ tipo: "em_espera_remota", ativa: true });
    expect(loja().chamada?.esperaRemota).toBe(true);
    emitir({ tipo: "em_espera_remota", ativa: false });
    expect(loja().chamada?.esperaRemota).toBe(false);
  });

  it("evento de chamada antiga não mexe na chamada nova", () => {
    const primeira = ligar();
    loja().desligar();
    ligar();
    primeira.emitir({ tipo: "falhou", motivo: "rede" });
    expect(loja().chamada?.fase).toBe("chamando");
  });

  it("estado da linha fica na store", () => {
    loja().definirLinha("outra_aba");
    expect(loja().linha).toBe("outra_aba");
  });
});
