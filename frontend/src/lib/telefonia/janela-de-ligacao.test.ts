import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ControleDeChamada, EventoDaChamada } from "./controle-de-chamada";
import {
  alvoDoNumeroDigitado,
  alvoEscolhido,
  gravacaoEfetiva,
  useJanelaDeLigacao,
} from "./janela-de-ligacao";
import type { AlvoDaLigacao, MembroDaEquipe, ModoDeGravacao } from "./tipos";

const LEAD: AlvoDaLigacao = { nome: "Marina Costa", numero: "(61) 99876-1234", canal: "fixo", ramal: null, ehLead: true, leadId: "lead-1" };
const COLEGA: MembroDaEquipe = { ramal: "21", nome: "Paula Mendes", funcao: "Comercial", situacao: "disponivel" };
const OFFLINE: MembroDaEquipe = { ramal: "23", nome: "Nayara Lima", funcao: "Comercial", situacao: "offline" };

function criarControle(modo: "demonstracao" | "real" = "demonstracao") {
  let aoMudar: ((evento: EventoDaChamada) => void) | null = null;
  const controle = {
    modo,
    discar: vi.fn((_destino: unknown, callback: (evento: EventoDaChamada) => void) => { aoMudar = callback; }),
    desligar: vi.fn(),
    definirMudo: vi.fn(),
    definirEspera: vi.fn(),
    enviarDtmf: vi.fn(),
    transferir: vi.fn(),
    definirGravacao: vi.fn(),
  } satisfies ControleDeChamada;
  return { controle, emitir: (evento: EventoDaChamada) => aoMudar?.(evento) };
}

const loja = () => useJanelaDeLigacao.getState();
const gravandoAgora = () => gravacaoEfetiva(loja().modoDeGravacao, loja().chamada?.gravando ?? false);

beforeEach(() => {
  useJanelaDeLigacao.setState(useJanelaDeLigacao.getInitialState(), true);
});

describe("número digitado", () => {
  it("vira 'Fora da agenda' só com dígitos de telefone; ramal com dois dígitos", () => {
    expect(alvoDoNumeroDigitado("6199", "clientes")).toBeNull();
    expect(alvoDoNumeroDigitado("(61) 3033-4000", "clientes")).toMatchObject({ numero: "(61) 3033-4000", ehLead: false, canal: "fixo" });
    expect(alvoDoNumeroDigitado("2", "ramal")).toBeNull();
    expect(alvoDoNumeroDigitado("21", "ramal")).toMatchObject({ canal: "interno", ramal: "21" });
  });

  it("o botão grande liga a seleção; sem seleção, o número digitado", () => {
    expect(alvoEscolhido({ canal: "clientes", busca: "", selecionado: null })).toBeNull();
    expect(alvoEscolhido({ canal: "clientes", busca: "61 3033 4000", selecionado: null })?.numero).toBe("61 3033 4000");
    expect(alvoEscolhido({ canal: "clientes", busca: "61 3033 4000", selecionado: LEAD })).toBe(LEAD);
  });
});

describe("seleção × ligar", () => {
  it("selecionar não liga; selecionar de novo desmarca", () => {
    const { controle } = criarControle();
    loja().definirControle(controle);
    loja().abrir();
    loja().selecionar(LEAD);
    expect(loja().selecionado).toBe(LEAD);
    expect(loja().tela).toBe("discar");
    expect(controle.discar).not.toHaveBeenCalled();
    loja().selecionar({ ...LEAD });
    expect(loja().selecionado).toBeNull();
  });

  it("ligar disca pelo controle e passa de chamando para conectada", () => {
    const { controle, emitir } = criarControle();
    loja().definirControle(controle);
    loja().abrir(LEAD);
    loja().ligar(LEAD);
    expect(controle.discar).toHaveBeenCalledWith(
      { tipo: "cliente", nome: "Marina Costa", numero: "(61) 99876-1234", leadId: "lead-1" },
      expect.any(Function),
    );
    expect(loja().chamada?.fase).toBe("chamando");
    emitir({ tipo: "conectada" });
    expect(loja().chamada?.fase).toBe("conectada");
    expect(loja().chamada?.conectadaEm).not.toBeNull();
  });

  it("com ligação em curso, abrir de outro lugar só traz a janela: não troca quem está na linha", () => {
    const { controle } = criarControle();
    loja().definirControle(controle);
    loja().abrir(LEAD);
    loja().ligar(LEAD);
    loja().alternarMinimizada();
    loja().abrir({ ...LEAD, nome: "Outro", leadId: "lead-2" });
    expect(loja().minimizada).toBe(false);
    expect(loja().chamada?.alvo).toBe(LEAD);
    loja().fechar();
    expect(loja().aberta).toBe(true);
  });
});

describe("modos de gravação (Gestão)", () => {
  it.each<[ModoDeGravacao, boolean, boolean]>([
    ["livre", true, false],
    ["manual", false, true],
    ["obrigatoria", true, true],
    ["desligada", false, false],
  ])("%s: começa gravando = %s; depois de alternar = %s", (modo, inicial, depois) => {
    const { controle, emitir } = criarControle();
    loja().definirControle(controle);
    loja().definirModoDeGravacao(modo);
    loja().ligar(LEAD);
    emitir({ tipo: "conectada" });
    expect(gravandoAgora()).toBe(inicial);
    loja().alternarGravacao();
    expect(gravandoAgora()).toBe(depois);
    // Obrigatória e desligada não mudam por clique: o controle só recebe o pedido inicial.
    const pedidos = modo === "livre" || modo === "manual" ? 2 : 1;
    expect(controle.definirGravacao).toHaveBeenCalledTimes(pedidos);
  });
});

describe("em chamada", () => {
  it("espera e transferir só depois de atender; DTMF vai pelo controle", () => {
    const { controle, emitir } = criarControle();
    loja().definirControle(controle);
    loja().ligar(LEAD);
    loja().alternarEspera();
    loja().abrirPainel("transferir");
    expect(loja().chamada).toMatchObject({ espera: false, painel: null });
    emitir({ tipo: "conectada" });
    loja().teclarDtmf("1#x");
    expect(controle.enviarDtmf).toHaveBeenCalledWith("1#");
    expect(loja().chamada?.dtmf).toBe("1#");
    loja().alternarEspera();
    expect(controle.definirEspera).toHaveBeenCalledWith(true);
  });

  it("transferência direta encerra como transferida; falar antes põe o cliente em espera", () => {
    const { controle, emitir } = criarControle();
    loja().definirControle(controle);
    loja().ligar(LEAD);
    emitir({ tipo: "conectada" });
    loja().escolherModoDeTransferencia("falar_antes");
    loja().transferirPara(COLEGA);
    expect(controle.transferir).toHaveBeenCalledWith("21", "falar_antes");
    expect(loja().chamada).toMatchObject({ espera: true, painel: null });

    loja().escolherModoDeTransferencia("direta");
    loja().transferirPara(OFFLINE);
    expect(controle.transferir).toHaveBeenCalledTimes(1);
    loja().transferirPara(COLEGA);
    expect(loja().tela).toBe("fim");
    expect(loja().fim).toMatchObject({ resultado: "transferida", transferidaPara: COLEGA });
  });

  it("desligar antes de atender dá 'não atendeu'; depois, 'encerrada' — e conta a ligação encerrada", () => {
    const { controle, emitir } = criarControle();
    loja().definirControle(controle);
    loja().ligar(LEAD);
    loja().desligar();
    expect(loja().fim?.resultado).toBe("nao_atendeu");
    expect(loja().encerradas).toBe(1);

    loja().ligarDeNovo();
    emitir({ tipo: "conectada" });
    loja().desligar();
    expect(controle.desligar).toHaveBeenCalledTimes(2);
    expect(loja().fim?.resultado).toBe("encerrada");
    expect(loja().encerradas).toBe(2);
  });
});

describe("concluir", () => {
  it("na demonstração não fecha nem grava: mostra o aviso", () => {
    const { controle } = criarControle("demonstracao");
    loja().definirControle(controle);
    loja().abrir(LEAD);
    loja().ligar(LEAD);
    loja().desligar();
    loja().anotar("Retornar amanhã");
    loja().concluir();
    expect(loja().aberta).toBe(true);
    expect(loja().fim?.avisoDeDemonstracao).toBe(true);
  });

  it("com o controle real, fecha a janela", () => {
    const { controle } = criarControle("real");
    loja().definirControle(controle);
    loja().abrir(LEAD);
    loja().ligar(LEAD);
    loja().desligar();
    loja().concluir();
    expect(loja().aberta).toBe(false);
  });
});
