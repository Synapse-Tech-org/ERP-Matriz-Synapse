/**
 * CONTROLE DE CHAMADA REAL (E239): softphone SIP do ramal do próprio usuário, pelo navegador, com
 * JsSIP sobre WebSocket seguro. Este arquivo só importa TIPOS do JsSIP; o módulo de verdade chega em
 * `dependencias.jssip`, carregado por `import()` dinâmico em `porta.ts` — fora do bundle principal.
 *
 * Senha SIP: entra só na configuração do agente (o JsSIP a omite dos próprios logs) e é esquecida
 * por este módulo logo depois; nunca vai para storage, URL ou console. `encerrar()` para o agente e
 * solta tudo (logout, aba fechada).
 */
import type { EndEvent, PeerConnectionEvent, RTCSession } from "jssip/lib/RTCSession";
import type { RTCSessionEvent, UA, UnRegisteredEvent } from "jssip/lib/UA";

import type {
  AvisoDeChamadaRecebida,
  ControleDeChamada,
  DestinoDaChamada,
  EstadoDaLinha,
  EventoDaChamada,
  MotivoDaFalha,
} from "../controle-de-chamada";
import type { EleicaoDaAba } from "./aba-unica";
import type { CredencialDoSoftphone } from "./credencial";
import type { Toque } from "./toque";

type ModuloJsSIP = typeof import("jssip");
type Parametros = Omit<CredencialDoSoftphone, "senhaSip">;
type AoMudar = (evento: EventoDaChamada) => void;

export interface DependenciasDoControleReal {
  jssip: ModuloJsSIP;
  /** Pede a credencial de novo ao backend (uma vez por falha de autenticação). */
  buscarCredencial: () => Promise<CredencialDoSoftphone>;
  eleicao: EleicaoDaAba;
  toque: Toque;
  /** Elemento que toca a voz do outro lado. Fica fora do DOM. */
  criarAudio: () => HTMLAudioElement;
  /** Onde ouvir `pagehide`; ausente nos testes. */
  janela?: Pick<Window, "addEventListener" | "removeEventListener">;
}

/** Backoff do registro quando a central recusa por motivo que não é a senha: 2 s, 4 s, … até 30 s. */
const ESPERA_MINIMA_S = 2;
const ESPERA_MAXIMA_S = 30;
const MIDIA_SO_AUDIO: MediaStreamConstraints = { audio: true, video: false };
const OCUPADO = { status_code: 486, reason_phrase: "Busy Here" };

/** Causas do JsSIP (`Constants.js`, `causes`) em que o destino simplesmente não atendeu. */
const CAUSAS_NAO_ATENDIDA = new Set(["Busy", "Rejected", "No Answer", "Unavailable", "Canceled"]);
const CAUSAS_DE_REDE = new Set(["Connection Error", "Request Timeout", "RTP Timeout"]);
const CAUSAS_DE_NUMERO = new Set(["Not Found", "Address Incomplete"]);

export function eventoDoFim(causa: string): EventoDaChamada {
  if (CAUSAS_NAO_ATENDIDA.has(causa)) return { tipo: "nao_atendeu" };
  return { tipo: "falhou", motivo: motivoDaFalha(causa) };
}

function motivoDaFalha(causa: string): MotivoDaFalha {
  if (causa === "User Denied Media Access") return "sem_microfone";
  if (CAUSAS_DE_REDE.has(causa)) return "rede";
  if (CAUSAS_DE_NUMERO.has(causa)) return "numero_invalido";
  return "central";
}

/** Só dígitos: o alvo da chamada nunca leva máscara, espaço nem texto digitado à mão. */
export function alvoSip(destino: DestinoDaChamada, parametros: Pick<Parametros, "dominioSip" | "prefixoDeSaida">): string | null {
  const digitos = (destino.tipo === "ramal" ? destino.ramal : destino.numero).replace(/\D/g, "");
  if (!digitos) return null;
  const usuario = destino.tipo === "ramal" ? digitos : `${parametros.prefixoDeSaida}${digitos}`;
  return `sip:${usuario}@${parametros.dominioSip}`;
}

let controleAtivo: ControleDeChamada | null = null;

/** Um agente por aba: criar outro encerra o anterior. */
export function criarControleReal(credencial: CredencialDoSoftphone, dependencias: DependenciasDoControleReal): ControleDeChamada {
  controleAtivo?.encerrar?.();
  const controle = montarControleReal(credencial, dependencias);
  controleAtivo = controle;
  return controle;
}

function montarControleReal(credencialInicial: CredencialDoSoftphone, dep: DependenciasDoControleReal): ControleDeChamada {
  const { jssip } = dep;
  const { senhaSip, ...semSenha } = credencialInicial;
  // Guardada só até o primeiro agente subir (esta aba pode esperar a vez na fila).
  let senhaPendente: string | null = senhaSip;
  let parametros: Parametros = semSenha;
  let agente: UA | null = null;
  let linha: EstadoDaLinha = "conectando";
  let encerrado = false;
  let pediuDeNovo = false;
  let tentativasDeRegistro = 0;
  let novoRegistro: ReturnType<typeof setTimeout> | null = null;
  let sessao: RTCSession | null = null;
  let aoMudarDaSessao: AoMudar | null = null;
  const ouvintesDaLinha = new Set<(estado: EstadoDaLinha) => void>();
  const ouvintesDeRecebida = new Set<(aviso: AvisoDeChamadaRecebida) => void>();
  const audio = dep.criarAudio();
  audio.autoplay = true;

  function mudarLinha(estado: EstadoDaLinha) {
    if (linha === estado) return;
    linha = estado;
    for (const ouvinte of ouvintesDaLinha) ouvinte(estado);
  }

  function avisar(aviso: AvisoDeChamadaRecebida) {
    for (const ouvinte of ouvintesDeRecebida) ouvinte(aviso);
  }

  function configuracaoIce(): RTCConfiguration {
    return {
      iceServers: parametros.iceServers.map((s) => ({
        urls: s.urls,
        ...(s.username ? { username: s.username } : {}),
        ...(s.credential ? { credential: s.credential } : {}),
      })),
    };
  }

  function ouvirAudio(conexao: RTCPeerConnection) {
    conexao.addEventListener("track", (evento) => {
      const [fluxo] = evento.streams;
      if (!fluxo) return;
      audio.srcObject = fluxo;
      void audio.play().catch(() => undefined);
    });
  }

  function soltarSessao() {
    sessao = null;
    aoMudarDaSessao = null;
    dep.toque.parar();
    audio.srcObject = null;
  }

  function aoTerminar(alvo: RTCSession, evento: EndEvent, estabelecida: boolean) {
    if (sessao !== alvo) return; // desligar/recusar/transferir daqui já atualizou a tela
    const aoMudar = aoMudarDaSessao;
    soltarSessao();
    if (!aoMudar) {
      avisar({ tipo: "cancelada" });
      return;
    }
    aoMudar(estabelecida ? { tipo: "encerrada_pelo_outro_lado" } : eventoDoFim(evento.cause));
  }

  function ouvirSessao(alvo: RTCSession) {
    let conectou = false;
    alvo.on("accepted", () => {
      if (sessao !== alvo || conectou) return;
      conectou = true;
      dep.toque.parar();
      aoMudarDaSessao?.({ tipo: "conectada" });
    });
    alvo.on("ended", (evento) => aoTerminar(alvo, evento, true));
    alvo.on("failed", (evento) => aoTerminar(alvo, evento, false));
    alvo.on("hold", (evento) => {
      if (sessao === alvo && evento.originator === "remote") aoMudarDaSessao?.({ tipo: "em_espera_remota", ativa: true });
    });
    alvo.on("unhold", (evento) => {
      if (sessao === alvo && evento.originator === "remote") aoMudarDaSessao?.({ tipo: "em_espera_remota", ativa: false });
    });
  }

  function receber(entrando: RTCSession) {
    const numero = entrando.remote_identity?.uri?.user ?? "";
    if (sessao) {
      entrando.terminate(OCUPADO);
      avisar({ tipo: "segunda_chamada", numero });
      return;
    }
    sessao = entrando;
    aoMudarDaSessao = null;
    entrando.on("peerconnection", (evento: PeerConnectionEvent) => ouvirAudio(evento.peerconnection));
    ouvirSessao(entrando);
    dep.toque.tocar();
    avisar({ tipo: "tocando", numero, nome: entrando.remote_identity?.display_name || null });
  }

  function agendarNovoRegistro() {
    if (novoRegistro) return;
    const espera = Math.min(ESPERA_MAXIMA_S, ESPERA_MINIMA_S * 2 ** tentativasDeRegistro);
    tentativasDeRegistro += 1;
    novoRegistro = setTimeout(() => {
      novoRegistro = null;
      if (!encerrado) agente?.register();
    }, espera * 1_000);
  }

  function pedirCredencialDeNovo() {
    pediuDeNovo = true;
    pararAgente();
    dep.buscarCredencial()
      .then((nova) => {
        if (encerrado) return;
        const { senhaSip: senhaNova, ...resto } = nova;
        parametros = resto;
        iniciarAgente(senhaNova);
      })
      .catch(() => {
        if (!encerrado) mudarLinha("falha_de_autenticacao");
      });
  }

  function aoFalharRegistro(causa: string | undefined) {
    if (encerrado) return;
    if (causa !== "Authentication Error") {
      mudarLinha("reconectando");
      agendarNovoRegistro();
      return;
    }
    if (!pediuDeNovo) {
      pedirCredencialDeNovo();
      return;
    }
    pararAgente();
    mudarLinha("falha_de_autenticacao");
  }

  function iniciarAgente(senha: string) {
    jssip.debug.disable();
    mudarLinha("conectando");
    const novo = new jssip.UA({
      sockets: [new jssip.WebSocketInterface(parametros.wssUrl)],
      uri: `sip:${parametros.usuarioSip}@${parametros.dominioSip}`,
      authorization_user: parametros.usuarioSip,
      password: senha,
      register: true,
      session_timers: false,
      connection_recovery_min_interval: ESPERA_MINIMA_S,
      connection_recovery_max_interval: ESPERA_MAXIMA_S,
    });
    novo.on("registered", () => {
      pediuDeNovo = false;
      tentativasDeRegistro = 0;
      mudarLinha("registrada");
    });
    novo.on("disconnected", () => {
      if (!encerrado && agente === novo) mudarLinha("reconectando");
    });
    novo.on("registrationFailed", (evento: UnRegisteredEvent) => {
      if (agente === novo) aoFalharRegistro(evento.cause);
    });
    novo.on("newRTCSession", (evento: RTCSessionEvent) => {
      if (agente === novo && evento.originator === "remote") receber(evento.session);
    });
    agente = novo;
    novo.start();
  }

  function pararAgente() {
    if (novoRegistro) clearTimeout(novoRegistro);
    novoRegistro = null;
    const antigo = agente;
    agente = null;
    antigo?.stop();
  }

  function encerrar() {
    if (encerrado) return;
    encerrado = true;
    senhaPendente = null;
    const atual = sessao;
    soltarSessao();
    if (atual && !atual.isEnded()) atual.terminate();
    pararAgente();
    dep.eleicao.liberar();
    mudarLinha("encerrada");
    ouvintesDaLinha.clear();
    ouvintesDeRecebida.clear();
    dep.janela?.removeEventListener("pagehide", encerrar);
    if (controleAtivo === controle) controleAtivo = null;
  }

  const controle: ControleDeChamada = {
    modo: "real",
    ramal: credencialInicial.ramal,
    // REFER com Replaces não foi provado contra a FS PBX: "Falar antes" fica escondido (lacuna do E239).
    transferenciaAssistida: false,

    discar(destino, aoMudar) {
      if (linha === "outra_aba") return aoMudar({ tipo: "falhou", motivo: "outra_aba" });
      if (!agente || linha !== "registrada" || sessao) return aoMudar({ tipo: "falhou", motivo: "linha_indisponivel" });
      const alvo = alvoSip(destino, parametros);
      if (!alvo) return aoMudar({ tipo: "falhou", motivo: "numero_invalido" });
      aoMudarDaSessao = aoMudar;
      try {
        const saindo = agente.call(alvo, {
          mediaConstraints: MIDIA_SO_AUDIO,
          pcConfig: configuracaoIce(),
          eventHandlers: { peerconnection: (evento: PeerConnectionEvent) => ouvirAudio(evento.peerconnection) },
        });
        sessao = saindo;
        ouvirSessao(saindo);
      } catch {
        aoMudarDaSessao = null;
        aoMudar({ tipo: "falhou", motivo: "central" });
      }
    },
    desligar() {
      const atual = sessao;
      soltarSessao();
      if (atual && !atual.isEnded()) atual.terminate();
    },
    definirMudo(ativo) {
      if (ativo) sessao?.mute({ audio: true });
      else sessao?.unmute({ audio: true });
    },
    definirEspera(ativa) {
      if (!sessao?.isEstablished()) return;
      if (ativa) sessao.hold();
      else sessao.unhold();
    },
    enviarDtmf(tons) {
      if (!sessao?.isEstablished()) return;
      const transportType = parametros.metodoDtmf === "INFO" ? jssip.C.DTMF_TRANSPORT.INFO : jssip.C.DTMF_TRANSPORT.RFC2833;
      sessao.sendDTMF(tons, { transportType });
    },
    transferir(ramal, modo) {
      const atual = sessao;
      if (modo !== "direta" || !atual?.isEstablished()) return;
      const alvo = alvoSip({ tipo: "ramal", nome: ramal, ramal }, parametros);
      if (!alvo) return;
      soltarSessao();
      // A central assume a ligação com o colega; a perna deste ramal cai quando o REFER termina.
      const soltarPerna = () => {
        if (!atual.isEnded()) atual.terminate();
      };
      atual.refer(alvo, { eventHandlers: { accepted: soltarPerna, failed: soltarPerna, requestFailed: soltarPerna } });
    },
    definirGravacao() {
      // Fase 1: `modoDeGravacao` é sempre "desligada". Gravação é da fase 5.
    },

    aoReceber(ouvinte) {
      ouvintesDeRecebida.add(ouvinte);
      return () => ouvintesDeRecebida.delete(ouvinte);
    },
    atender(aoMudar) {
      if (!sessao || aoMudarDaSessao) return;
      aoMudarDaSessao = aoMudar;
      dep.toque.parar();
      sessao.answer({ mediaConstraints: MIDIA_SO_AUDIO, pcConfig: configuracaoIce() });
    },
    recusar() {
      const atual = sessao;
      if (!atual || aoMudarDaSessao) return;
      soltarSessao();
      atual.terminate(OCUPADO);
    },
    aoMudarLinha(ouvinte) {
      ouvintesDaLinha.add(ouvinte);
      ouvinte(linha);
      return () => ouvintesDaLinha.delete(ouvinte);
    },
    encerrar,
  };

  dep.janela?.addEventListener("pagehide", encerrar);
  dep.eleicao
    .aguardarVez(() => mudarLinha("outra_aba"))
    .then(() => {
      const senha = senhaPendente;
      senhaPendente = null;
      if (!encerrado && senha) iniciarAgente(senha);
    })
    .catch(() => {
      // VezCancelada: a aba foi encerrada antes de chegar a vez. Nada a registrar.
    });
  return controle;
}
