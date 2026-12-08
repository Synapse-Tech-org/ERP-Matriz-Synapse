import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AvisoDeChamadaRecebida, EstadoDaLinha, EventoDaChamada } from "../controle-de-chamada";
import type { EleicaoDaAba } from "./aba-unica";
import { alvoSip, criarControleReal, eventoDoFim, type DependenciasDoControleReal } from "./controle-real";
import type { CredencialDoSoftphone } from "./credencial";

// Valores FALSOS, só deste teste. Nenhum vem da central real.
const SENHA_FALSA = "senha-sip-falsa-do-teste-e239";
const SENHA_FALSA_NOVA = "senha-sip-falsa-renovada-e239";
const CREDENCIAL: CredencialDoSoftphone = {
  ramal: "201",
  usuarioSip: "201",
  senhaSip: SENHA_FALSA,
  dominioSip: "pabx.exemplo.test",
  wssUrl: "wss://pabx.exemplo.test:7443",
  iceServers: [{ urls: ["stun:stun.exemplo.test:3478"], username: null, credential: null }],
  metodoDtmf: "RFC2833",
  prefixoDeSaida: "0",
  modoDeGravacao: "desligada",
};

type Ouvinte = (dados?: unknown) => void;

class Emissor {
  private readonly ouvintes = new Map<string, Ouvinte[]>();
  on(evento: string, ouvinte: Ouvinte) {
    this.ouvintes.set(evento, [...(this.ouvintes.get(evento) ?? []), ouvinte]);
    return this;
  }
  emitir(evento: string, dados?: unknown) {
    for (const ouvinte of this.ouvintes.get(evento) ?? []) ouvinte(dados);
  }
}

class SessaoFalsa extends Emissor {
  remote_identity = { display_name: "Cliente Exemplo", uri: { user: "61998761234" } };
  encerrada = false;
  estabelecida = false;
  terminacoes: unknown[] = [];
  atendimento: unknown = null;
  dtmf: { tons: string; opcoes: unknown }[] = [];
  referido: { alvo: string; opcoes: { eventHandlers: Record<string, () => void> } } | null = null;
  emEspera = false;
  mudo = false;
  answer(opcoes: unknown) { this.atendimento = opcoes; }
  terminate(opcoes?: unknown) { this.terminacoes.push(opcoes ?? null); this.encerrada = true; }
  isEnded() { return this.encerrada; }
  isEstablished() { return this.estabelecida; }
  sendDTMF(tons: string, opcoes: unknown) { this.dtmf.push({ tons, opcoes }); }
  hold() { this.emEspera = true; return true; }
  unhold() { this.emEspera = false; return true; }
  mute() { this.mudo = true; }
  unmute() { this.mudo = false; }
  refer(alvo: string, opcoes: { eventHandlers: Record<string, () => void> }) { this.referido = { alvo, opcoes }; }
}

class AgenteFalso extends Emissor {
  static criados: AgenteFalso[] = [];
  iniciado = false;
  parado = false;
  registros = 0;
  chamadas: { alvo: string; opcoes: Record<string, unknown>; sessao: SessaoFalsa }[] = [];
  constructor(readonly configuracao: Record<string, unknown>) {
    super();
    AgenteFalso.criados.push(this);
  }
  start() { this.iniciado = true; }
  stop() { this.parado = true; }
  register() { this.registros += 1; }
  call(alvo: string, opcoes: Record<string, unknown>) {
    const sessao = new SessaoFalsa();
    this.chamadas.push({ alvo, opcoes, sessao });
    return sessao;
  }
}

const jssipFalso = {
  UA: AgenteFalso,
  WebSocketInterface: class { constructor(readonly url: string) {} },
  debug: { disable: vi.fn() },
  C: { DTMF_TRANSPORT: { INFO: "INFO", RFC2833: "RFC2833" } },
} as unknown as DependenciasDoControleReal["jssip"];

function eleicaoFalsa(vez: "agora" | "outra_aba" = "agora") {
  let darAVez: () => void = () => undefined;
  const liberar = vi.fn();
  const eleicao: EleicaoDaAba = {
    aguardarVez: (aoEsperar) => new Promise<void>((resolver) => {
      if (vez === "agora") return resolver();
      aoEsperar();
      darAVez = resolver;
    }),
    liberar,
  };
  return { eleicao, liberar, darAVez: () => darAVez() };
}

function montar(opcoes: { vez?: "agora" | "outra_aba"; buscarCredencial?: () => Promise<CredencialDoSoftphone> } = {}) {
  const { eleicao, liberar, darAVez } = eleicaoFalsa(opcoes.vez);
  const toque = { tocar: vi.fn(), parar: vi.fn() };
  const audio = { autoplay: false, srcObject: null as unknown, play: vi.fn(() => Promise.resolve()) };
  const janela = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  const buscarCredencial = vi.fn(opcoes.buscarCredencial ?? (() => Promise.resolve({ ...CREDENCIAL, senhaSip: SENHA_FALSA_NOVA })));
  const controle = criarControleReal(CREDENCIAL, {
    jssip: jssipFalso,
    buscarCredencial,
    eleicao,
    toque,
    criarAudio: () => audio as unknown as HTMLAudioElement,
    janela,
  });
  const linhas: EstadoDaLinha[] = [];
  const avisos: AvisoDeChamadaRecebida[] = [];
  controle.aoMudarLinha?.((linha) => linhas.push(linha));
  controle.aoReceber?.((aviso) => avisos.push(aviso));
  return { controle, liberar, darAVez, toque, audio, janela, buscarCredencial, linhas, avisos };
}

async function agenteRegistrado() {
  await vi.waitFor(() => expect(AgenteFalso.criados).toHaveLength(1));
  const agente = AgenteFalso.criados[0];
  agente.emitir("registered", {});
  return agente;
}

function chamadaRecebida(agente: AgenteFalso, numero = "61998761234") {
  const sessao = new SessaoFalsa();
  sessao.remote_identity = { display_name: "", uri: { user: numero } };
  agente.emitir("newRTCSession", { originator: "remote", session: sessao });
  return sessao;
}

beforeEach(() => {
  AgenteFalso.criados = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe("controle real: registro do ramal", () => {
  it("registra com o usuário e o domínio da credencial, em wss, e só a configuração do agente recebe a senha", async () => {
    const { controle, linhas } = montar();
    const agente = await agenteRegistrado();

    expect(controle.modo).toBe("real");
    expect(controle.ramal).toBe("201");
    expect(agente.configuracao).toMatchObject({
      uri: "sip:201@pabx.exemplo.test",
      authorization_user: "201",
      password: SENHA_FALSA,
      register: true,
    });
    expect((agente.configuracao.sockets as { url: string }[])[0].url).toBe("wss://pabx.exemplo.test:7443");
    expect(agente.iniciado).toBe(true);
    expect(jssipFalso.debug.disable).toHaveBeenCalled();
    expect(linhas).toEqual(["conectando", "registrada"]);
    expect(JSON.stringify(controle)).not.toContain(SENHA_FALSA);
  });

  it("outra aba registrada: espera a vez, avisa e assume quando a outra sai", async () => {
    const { linhas, darAVez } = montar({ vez: "outra_aba" });
    await vi.waitFor(() => expect(linhas).toContain("outra_aba"));
    expect(AgenteFalso.criados).toHaveLength(0);

    darAVez();
    await vi.waitFor(() => expect(AgenteFalso.criados).toHaveLength(1));
    expect(linhas.at(-1)).toBe("conectando");
  });

  it("ligar com o telefone ativo em outra aba falha com o motivo, sem chamar ninguém", async () => {
    const { controle, linhas } = montar({ vez: "outra_aba" });
    await vi.waitFor(() => expect(linhas).toContain("outra_aba"));
    const eventos: EventoDaChamada[] = [];
    controle.discar({ tipo: "cliente", nome: "Cliente", numero: "61998761234", leadId: null }, (e) => eventos.push(e));
    expect(eventos).toEqual([{ tipo: "falhou", motivo: "outra_aba" }]);
  });

  it("falha de autenticação pede a credencial de novo uma única vez; na segunda, para e avisa", async () => {
    const { buscarCredencial, linhas } = montar();
    await vi.waitFor(() => expect(AgenteFalso.criados).toHaveLength(1));
    const primeiro = AgenteFalso.criados[0];

    primeiro.emitir("registrationFailed", { cause: "Authentication Error" });
    await vi.waitFor(() => expect(AgenteFalso.criados).toHaveLength(2));
    expect(primeiro.parado).toBe(true);
    expect(buscarCredencial).toHaveBeenCalledTimes(1);
    const segundo = AgenteFalso.criados[1];
    expect(segundo.configuracao.password).toBe(SENHA_FALSA_NOVA);

    segundo.emitir("registrationFailed", { cause: "Authentication Error" });
    expect(buscarCredencial).toHaveBeenCalledTimes(1);
    expect(segundo.parado).toBe(true);
    expect(linhas.at(-1)).toBe("falha_de_autenticacao");
  });

  it("recusa que não é de senha tenta registrar de novo com espera crescente", async () => {
    const { linhas } = montar();
    await vi.waitFor(() => expect(AgenteFalso.criados).toHaveLength(1));
    const agente = AgenteFalso.criados[0];
    vi.useFakeTimers();

    agente.emitir("registrationFailed", { cause: "Request Timeout" });
    expect(linhas.at(-1)).toBe("reconectando");
    vi.advanceTimersByTime(1_999);
    expect(agente.registros).toBe(0);
    vi.advanceTimersByTime(1);
    expect(agente.registros).toBe(1);

    agente.emitir("registrationFailed", { cause: "Request Timeout" });
    vi.advanceTimersByTime(3_999);
    expect(agente.registros).toBe(1);
    vi.advanceTimersByTime(1);
    expect(agente.registros).toBe(2);
  });

  it("queda do WebSocket mostra reconectando (o JsSIP reconecta com backoff de 2 a 30 s)", async () => {
    const { linhas } = montar();
    const agente = await agenteRegistrado();
    expect(agente.configuracao).toMatchObject({ connection_recovery_min_interval: 2, connection_recovery_max_interval: 30 });
    agente.emitir("disconnected", {});
    expect(linhas.at(-1)).toBe("reconectando");
  });

  it("encerrar para o agente, solta a vez da aba, sai do pagehide e não liga mais", async () => {
    const { controle, liberar, janela, linhas } = montar();
    const agente = await agenteRegistrado();
    expect(janela.addEventListener).toHaveBeenCalledWith("pagehide", controle.encerrar);

    controle.encerrar?.();

    expect(agente.parado).toBe(true);
    expect(liberar).toHaveBeenCalled();
    expect(janela.removeEventListener).toHaveBeenCalledWith("pagehide", controle.encerrar);
    expect(linhas.at(-1)).toBe("encerrada");
    const eventos: EventoDaChamada[] = [];
    controle.discar({ tipo: "ramal", nome: "Colega", ramal: "202" }, (e) => eventos.push(e));
    expect(eventos).toEqual([{ tipo: "falhou", motivo: "linha_indisponivel" }]);
  });

  it("um controle por aba: criar outro encerra o anterior", async () => {
    const primeiro = montar();
    const agente = await agenteRegistrado();
    montar();
    expect(agente.parado).toBe(true);
    expect(primeiro.liberar).toHaveBeenCalled();
  });
});

describe("controle real: ligação feita", () => {
  it("disca INVITE para sip:{prefixo+dígitos}@{dominio}, só áudio, com os servidores ICE", async () => {
    const { controle } = montar();
    const agente = await agenteRegistrado();
    const eventos: EventoDaChamada[] = [];

    controle.discar({ tipo: "cliente", nome: "Cliente", numero: "(61) 99876-1234", leadId: null }, (e) => eventos.push(e));

    const [chamada] = agente.chamadas;
    expect(chamada.alvo).toBe("sip:061998761234@pabx.exemplo.test");
    expect(chamada.opcoes.mediaConstraints).toEqual({ audio: true, video: false });
    expect(chamada.opcoes.pcConfig).toEqual({ iceServers: [{ urls: ["stun:stun.exemplo.test:3478"] }] });
    expect(typeof (chamada.opcoes.eventHandlers as Record<string, unknown>).peerconnection).toBe("function");

    chamada.sessao.emitir("accepted", {});
    expect(eventos).toEqual([{ tipo: "conectada" }]);
  });

  it("ramal vai sem prefixo de saída", async () => {
    const { controle } = montar();
    const agente = await agenteRegistrado();
    controle.discar({ tipo: "ramal", nome: "Colega", ramal: "202" }, () => undefined);
    expect(agente.chamadas[0].alvo).toBe("sip:202@pabx.exemplo.test");
  });

  it("toca o áudio do outro lado quando a conexão recebe a trilha", async () => {
    const { controle, audio } = montar();
    const agente = await agenteRegistrado();
    controle.discar({ tipo: "ramal", nome: "Colega", ramal: "202" }, () => undefined);
    const conexao = new EventTarget();
    const handlers = agente.chamadas[0].opcoes.eventHandlers as { peerconnection: (e: unknown) => void };
    handlers.peerconnection({ peerconnection: conexao });
    const fluxo = { id: "fluxo-falso" };
    conexao.dispatchEvent(Object.assign(new Event("track"), { streams: [fluxo] }));
    expect(audio.srcObject).toBe(fluxo);
    expect(audio.play).toHaveBeenCalled();
  });

  it("desligar termina a sessão (CANCEL ou BYE pelo JsSIP) e ignora o aviso que vier depois", async () => {
    const { controle } = montar();
    const agente = await agenteRegistrado();
    const eventos: EventoDaChamada[] = [];
    controle.discar({ tipo: "ramal", nome: "Colega", ramal: "202" }, (e) => eventos.push(e));
    const { sessao } = agente.chamadas[0];

    controle.desligar();
    sessao.emitir("failed", { originator: "local", cause: "Canceled" });

    expect(sessao.terminacoes).toHaveLength(1);
    expect(eventos).toEqual([]);
  });

  it.each([
    ["Busy", { tipo: "nao_atendeu" }],
    ["No Answer", { tipo: "nao_atendeu" }],
    ["Rejected", { tipo: "nao_atendeu" }],
    ["Unavailable", { tipo: "nao_atendeu" }],
    ["User Denied Media Access", { tipo: "falhou", motivo: "sem_microfone" }],
    ["Not Found", { tipo: "falhou", motivo: "numero_invalido" }],
    ["Connection Error", { tipo: "falhou", motivo: "rede" }],
    ["SIP Failure Code", { tipo: "falhou", motivo: "central" }],
  ])("falha %s vira %j", async (causa, esperado) => {
    const { controle } = montar();
    const agente = await agenteRegistrado();
    const eventos: EventoDaChamada[] = [];
    controle.discar({ tipo: "ramal", nome: "Colega", ramal: "202" }, (e) => eventos.push(e));
    agente.chamadas[0].sessao.emitir("failed", { originator: causa === "User Denied Media Access" ? "local" : "remote", cause: causa });
    expect(eventos).toEqual([esperado]);
  });

  it("o outro lado desligou: encerrada_pelo_outro_lado; espera do outro lado: em_espera_remota", async () => {
    const { controle } = montar();
    const agente = await agenteRegistrado();
    const eventos: EventoDaChamada[] = [];
    controle.discar({ tipo: "ramal", nome: "Colega", ramal: "202" }, (e) => eventos.push(e));
    const { sessao } = agente.chamadas[0];
    sessao.emitir("accepted", {});
    sessao.emitir("hold", { originator: "remote" });
    sessao.emitir("hold", { originator: "local" });
    sessao.emitir("unhold", { originator: "remote" });
    sessao.emitir("ended", { originator: "remote", cause: "Terminated" });
    expect(eventos).toEqual([
      { tipo: "conectada" },
      { tipo: "em_espera_remota", ativa: true },
      { tipo: "em_espera_remota", ativa: false },
      { tipo: "encerrada_pelo_outro_lado" },
    ]);
  });

  it("mudo, espera e DTMF RFC 2833 vão para a sessão estabelecida", async () => {
    const { controle } = montar();
    const agente = await agenteRegistrado();
    controle.discar({ tipo: "ramal", nome: "Colega", ramal: "202" }, () => undefined);
    const { sessao } = agente.chamadas[0];
    sessao.estabelecida = true;

    controle.definirMudo(true);
    controle.definirEspera(true);
    controle.enviarDtmf("12#");

    expect(sessao.mudo).toBe(true);
    expect(sessao.emEspera).toBe(true);
    expect(sessao.dtmf).toEqual([{ tons: "12#", opcoes: { transportType: "RFC2833" } }]);
  });

  it("transferência direta manda REFER para o ramal e solta a perna quando a central aceita; assistida fica escondida", async () => {
    const { controle } = montar();
    const agente = await agenteRegistrado();
    controle.discar({ tipo: "cliente", nome: "Cliente", numero: "61998761234", leadId: null }, () => undefined);
    const { sessao } = agente.chamadas[0];
    sessao.estabelecida = true;

    expect(controle.transferenciaAssistida).toBe(false);
    controle.transferir("203", "falar_antes");
    expect(sessao.referido).toBeNull();

    controle.transferir("203", "direta");
    expect(sessao.referido?.alvo).toBe("sip:203@pabx.exemplo.test");
    expect(sessao.terminacoes).toHaveLength(0);
    sessao.referido?.opcoes.eventHandlers.accepted();
    expect(sessao.terminacoes).toHaveLength(1);
  });

  it("número sem dígitos não disca", async () => {
    const { controle } = montar();
    const agente = await agenteRegistrado();
    const eventos: EventoDaChamada[] = [];
    controle.discar({ tipo: "cliente", nome: "?", numero: "sem número", leadId: null }, (e) => eventos.push(e));
    expect(agente.chamadas).toHaveLength(0);
    expect(eventos).toEqual([{ tipo: "falhou", motivo: "numero_invalido" }]);
  });
});

describe("controle real: ligação recebida", () => {
  it("toca, avisa com o número e atende com microfone e ICE", async () => {
    const { controle, toque, avisos } = montar();
    const agente = await agenteRegistrado();
    const sessao = chamadaRecebida(agente);

    expect(toque.tocar).toHaveBeenCalled();
    expect(avisos).toEqual([{ tipo: "tocando", numero: "61998761234", nome: null }]);

    const eventos: EventoDaChamada[] = [];
    controle.atender?.((e) => eventos.push(e));
    expect(toque.parar).toHaveBeenCalled();
    expect(sessao.atendimento).toEqual({
      mediaConstraints: { audio: true, video: false },
      pcConfig: { iceServers: [{ urls: ["stun:stun.exemplo.test:3478"] }] },
    });
    sessao.emitir("accepted", {});
    expect(eventos).toEqual([{ tipo: "conectada" }]);
  });

  it("recusar responde 486 e para o toque", async () => {
    const { controle, toque } = montar();
    const agente = await agenteRegistrado();
    const sessao = chamadaRecebida(agente);
    controle.recusar?.();
    expect(sessao.terminacoes).toEqual([{ status_code: 486, reason_phrase: "Busy Here" }]);
    expect(toque.parar).toHaveBeenCalled();
  });

  it("quem ligou desistiu antes de atender: aviso de cancelada", async () => {
    const { avisos } = montar();
    const agente = await agenteRegistrado();
    const sessao = chamadaRecebida(agente);
    sessao.emitir("failed", { originator: "remote", cause: "Canceled" });
    expect(avisos.at(-1)).toEqual({ tipo: "cancelada" });
  });

  it("segunda ligação com uma em curso: recusa com 486 e avisa a tela", async () => {
    const { controle, avisos } = montar();
    const agente = await agenteRegistrado();
    controle.discar({ tipo: "ramal", nome: "Colega", ramal: "202" }, () => undefined);
    const segunda = chamadaRecebida(agente, "6133334444");
    expect(segunda.terminacoes).toEqual([{ status_code: 486, reason_phrase: "Busy Here" }]);
    expect(avisos).toEqual([{ tipo: "segunda_chamada", numero: "6133334444" }]);
  });
});

describe("a senha SIP não vaza", () => {
  it("não aparece em console, localStorage, sessionStorage nem na URL durante o ciclo inteiro", async () => {
    const espioes = (["log", "info", "warn", "error", "debug"] as const).map((nivel) => vi.spyOn(console, nivel));
    const { controle } = montar();
    const agente = await agenteRegistrado();
    controle.discar({ tipo: "cliente", nome: "Cliente", numero: "61998761234", leadId: null }, () => undefined);
    agente.chamadas[0].sessao.emitir("failed", { originator: "remote", cause: "Busy" });
    agente.emitir("registrationFailed", { cause: "Authentication Error" });
    await vi.waitFor(() => expect(AgenteFalso.criados).toHaveLength(2));
    controle.encerrar?.();

    const escrito = espioes.flatMap((espiao) => espiao.mock.calls.flat().map(String)).join("\n");
    expect(escrito).not.toContain(SENHA_FALSA);
    expect(escrito).not.toContain(SENHA_FALSA_NOVA);
    for (const armazenamento of [localStorage, sessionStorage]) {
      for (let i = 0; i < armazenamento.length; i += 1) {
        const chave = armazenamento.key(i) ?? "";
        expect(`${chave}=${armazenamento.getItem(chave)}`).not.toContain(SENHA_FALSA);
      }
    }
    expect(window.location.href).not.toContain(SENHA_FALSA);
    espioes.forEach((espiao) => espiao.mockRestore());
  });
});

describe("apoio", () => {
  it("eventoDoFim e alvoSip", () => {
    expect(eventoDoFim("Canceled")).toEqual({ tipo: "nao_atendeu" });
    expect(eventoDoFim("RTP Timeout")).toEqual({ tipo: "falhou", motivo: "rede" });
    expect(alvoSip({ tipo: "ramal", nome: "", ramal: "" }, CREDENCIAL)).toBeNull();
  });
});
