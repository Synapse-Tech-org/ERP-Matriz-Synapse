"use client";

import { create } from "zustand";

import type {
  AvisoDeChamadaRecebida,
  ControleDeChamada,
  DestinoDaChamada,
  EstadoDaLinha,
  EventoDaChamada,
  ModoDeTransferencia,
  MotivoDaFalha,
} from "./controle-de-chamada";
import type { AlvoDaLigacao, MembroDaEquipe, ModoDeGravacao } from "./tipos";

/**
 * Estado da janela de ligação (E236 §5). Vive numa store global, fora da árvore das páginas: a
 * janela é montada no shell e a chamada sobrevive à troca de rota. As ações da chamada passam
 * sempre pelo `ControleDeChamada` — a store só guarda o que a tela mostra.
 */

export type TelaDaJanela = "discar" | "chamada" | "fim";
export type CanalDaJanela = "clientes" | "ramal";
export type AbaDaJanela = "contatos" | "recentes" | "teclado";
export type PainelDaChamada = "teclado" | "transferir" | "nota" | null;
export type ResultadoDaLigacao = "encerrada" | "nao_atendeu" | "transferida" | "falhou" | "perdida";

export interface ChamadaNaJanela {
  alvo: AlvoDaLigacao;
  /** "recebendo": ligação chegando ao ramal, ainda não atendida (softphone real, E239). */
  fase: "chamando" | "conectada" | "recebendo";
  conectadaEm: number | null;
  mudo: boolean;
  espera: boolean;
  gravando: boolean;
  painel: PainelDaChamada;
  dtmf: string;
  modoDeTransferencia: ModoDeTransferencia;
  /** O outro lado pôs a ligação em espera (softphone real). */
  esperaRemota?: boolean;
}

export interface FimDaLigacao {
  alvo: AlvoDaLigacao;
  resultado: ResultadoDaLigacao;
  duracaoSegundos: number;
  transferidaPara: MembroDaEquipe | null;
  /** Concluir numa chamada de demonstração: mostra o aviso de que nada foi gravado. */
  avisoDeDemonstracao: boolean;
  /** Só com resultado "falhou": por que a ligação não aconteceu. */
  motivoDaFalha?: MotivoDaFalha;
}

/** Elemento que a janela não pode cobrir: o composer (fica acima dele) ou um painel à direita. */
export interface Obstaculo {
  elemento: HTMLElement;
  lado: "abaixo" | "direita";
}

interface EstadoDaJanela {
  aberta: boolean;
  minimizada: boolean;
  tela: TelaDaJanela;
  canal: CanalDaJanela;
  aba: AbaDaJanela;
  busca: string;
  selecionado: AlvoDaLigacao | null;
  chamada: ChamadaNaJanela | null;
  fim: FimDaLigacao | null;
  nota: string;
  modoDeGravacao: ModoDeGravacao;
  /** Conta as ligações encerradas: quem mostra o log e os recentes recarrega quando muda. */
  encerradas: number;
  controle: ControleDeChamada | null;
  /** Registro do ramal no softphone real; `null` na demonstração. */
  linha: EstadoDaLinha | null;
  /** Número de uma segunda ligação recusada enquanto havia outra na linha. */
  segundaChamada: string | null;
  obstaculos: Obstaculo[];

  abrir: (alvo?: AlvoDaLigacao) => void;
  fechar: () => void;
  alternarMinimizada: () => void;
  definirControle: (controle: ControleDeChamada) => void;
  definirModoDeGravacao: (modo: ModoDeGravacao) => void;
  definirLinha: (linha: EstadoDaLinha | null) => void;
  receber: (aviso: AvisoDeChamadaRecebida) => void;
  atender: () => void;
  recusar: () => void;
  dispensarSegundaChamada: () => void;
  /** A busca de leads achou quem está ligando: a tela e o "Ligar de novo" passam a usar o lead. */
  identificarChamador: (alvo: AlvoDaLigacao) => void;

  escolherCanal: (canal: CanalDaJanela) => void;
  escolherAba: (aba: AbaDaJanela) => void;
  digitarBusca: (texto: string) => void;
  teclar: (tecla: string) => void;
  apagar: () => void;
  selecionar: (alvo: AlvoDaLigacao) => void;

  ligar: (alvo: AlvoDaLigacao) => void;
  desligar: () => void;
  alternarMudo: () => void;
  alternarEspera: () => void;
  alternarGravacao: () => void;
  abrirPainel: (painel: PainelDaChamada) => void;
  teclarDtmf: (tons: string) => void;
  escolherModoDeTransferencia: (modo: ModoDeTransferencia) => void;
  transferirPara: (membro: MembroDaEquipe) => void;
  anotar: (texto: string) => void;
  ligarDeNovo: () => void;
  concluir: () => void;

  registrarObstaculo: (obstaculo: Obstaculo) => () => void;
}

export const TECLAS_DO_TECLADO = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"] as const;
const LIMITE_DTMF = 14;
/** Dígitos mínimos para "Ligar para …": telefone com DDD; ramal tem 2 ou mais. */
const DIGITOS_DE_TELEFONE = 8;
const DIGITOS_DE_RAMAL = 2;

export function soDigitos(texto: string | null | undefined): string {
  return (texto ?? "").replace(/\D/g, "");
}

/** Só o que um teclado de telefone aceita, como no mockup. */
export function limparNumeroDigitado(texto: string): string {
  return texto.replace(/[^0-9*#+() -]/g, "");
}

export function chaveDoAlvo(alvo: AlvoDaLigacao): string {
  if (alvo.canal === "interno" && alvo.ramal) return `ramal:${alvo.ramal}`;
  if (alvo.leadId) return `lead:${alvo.leadId}`;
  return `numero:${soDigitos(alvo.numero)}`;
}

export function ehRamal(alvo: AlvoDaLigacao): boolean {
  return alvo.canal === "interno" && Boolean(alvo.ramal);
}

/** Dá para ligar se é ramal ou se tem número. */
export function podeLigarPara(alvo: AlvoDaLigacao): boolean {
  return ehRamal(alvo) || soDigitos(alvo.numero).length > 0;
}

/** O número digitado na busca vira um alvo "fora da agenda" quando tem dígitos suficientes. */
export function alvoDoNumeroDigitado(busca: string, canal: CanalDaJanela): AlvoDaLigacao | null {
  const digitos = soDigitos(busca);
  if (canal === "ramal") {
    return digitos.length >= DIGITOS_DE_RAMAL
      ? { nome: digitos, numero: null, canal: "interno", ramal: digitos, ehLead: false }
      : null;
  }
  return digitos.length >= DIGITOS_DE_TELEFONE
    ? { nome: busca.trim(), numero: busca.trim(), canal: "fixo", ramal: null, ehLead: false }
    : null;
}

/** O que o botão grande de baixo liga: a linha selecionada ou, sem seleção, o número digitado. */
export function alvoEscolhido(estado: Pick<EstadoDaJanela, "selecionado" | "busca" | "canal">): AlvoDaLigacao | null {
  return estado.selecionado ?? alvoDoNumeroDigitado(estado.busca, estado.canal);
}

export function destinoDoAlvo(alvo: AlvoDaLigacao): DestinoDaChamada | null {
  if (ehRamal(alvo)) return { tipo: "ramal", nome: alvo.nome, ramal: alvo.ramal as string };
  if (!alvo.numero || soDigitos(alvo.numero).length === 0) return null;
  return { tipo: "cliente", nome: alvo.nome, numero: alvo.numero, leadId: alvo.leadId ?? null };
}

/** O modo da Gestão manda: obrigatória sempre grava, desligada nunca. */
export function gravacaoEfetiva(modo: ModoDeGravacao, gravando: boolean): boolean {
  if (modo === "obrigatoria") return true;
  if (modo === "desligada") return false;
  return gravando;
}

export function comecaGravando(modo: ModoDeGravacao): boolean {
  return modo === "livre" || modo === "obrigatoria";
}

/** Até 6 dígitos é ramal de colega; mais que isso, número de fora (o mesmo corte do prefixo da central). */
const MAXIMO_DE_DIGITOS_DE_RAMAL = 6;

/** Quem está ligando: o nome vem da central quando ela manda; a busca do lead completa na tela. */
export function alvoDaChamadaRecebida(numero: string, nome: string | null): AlvoDaLigacao {
  const digitos = soDigitos(numero);
  if (digitos.length > 0 && digitos.length <= MAXIMO_DE_DIGITOS_DE_RAMAL) {
    return { nome: nome || digitos, numero: null, canal: "interno", ramal: digitos, ehLead: false };
  }
  return { nome: nome || numero, numero, canal: "fixo", ramal: null, ehLead: false };
}

const DISCAR_LIMPO = { tela: "discar" as const, aba: "contatos" as const, busca: "", selecionado: null, fim: null, nota: "" };

export const useJanelaDeLigacao = create<EstadoDaJanela>((set, get) => {
  function encerrarNaTela(resultado: ResultadoDaLigacao, transferidaPara: MembroDaEquipe | null, motivoDaFalha?: MotivoDaFalha) {
    const { chamada, encerradas } = get();
    if (!chamada) return;
    const duracaoSegundos = chamada.conectadaEm === null ? 0 : Math.max(0, Math.round((Date.now() - chamada.conectadaEm) / 1000));
    set({
      tela: "fim",
      minimizada: false,
      chamada: null,
      fim: {
        alvo: chamada.alvo,
        resultado,
        duracaoSegundos,
        transferidaPara,
        avisoDeDemonstracao: false,
        ...(motivoDaFalha ? { motivoDaFalha } : {}),
      },
      encerradas: encerradas + 1,
      segundaChamada: null,
    });
  }

  function atualizarChamada(mudancas: Partial<ChamadaNaJanela>) {
    const { chamada } = get();
    if (chamada) set({ chamada: { ...chamada, ...mudancas } });
  }

  /** Conta as chamadas abertas na tela: o aviso de uma chamada antiga nunca mexe na atual. */
  let sequencia = 0;

  /** Avisos do controle para a chamada `numero`; ignorados se a tela já passou para outra. */
  function ouvirEventos(numero: number) {
    return (evento: EventoDaChamada) => {
      if (sequencia !== numero || !get().chamada) return;
      switch (evento.tipo) {
        case "conectada":
          atualizarChamada({ fase: "conectada", conectadaEm: Date.now() });
          return;
        case "nao_atendeu":
          encerrarNaTela("nao_atendeu", null);
          return;
        case "encerrada_pelo_outro_lado":
          encerrarNaTela("encerrada", null);
          return;
        case "falhou":
          encerrarNaTela("falhou", null, evento.motivo);
          return;
        case "em_espera_remota":
          atualizarChamada({ esperaRemota: evento.ativa });
          return;
      }
    };
  }

  function chamadaNova(alvo: AlvoDaLigacao, fase: ChamadaNaJanela["fase"], gravando: boolean): ChamadaNaJanela {
    return { alvo, fase, conectadaEm: null, mudo: false, espera: false, gravando, painel: null, dtmf: "", modoDeTransferencia: "direta" };
  }

  return {
    aberta: false,
    minimizada: false,
    tela: "discar",
    canal: "clientes",
    aba: "contatos",
    busca: "",
    selecionado: null,
    chamada: null,
    fim: null,
    nota: "",
    modoDeGravacao: "livre",
    encerradas: 0,
    controle: null,
    linha: null,
    segundaChamada: null,
    obstaculos: [],

    abrir: (alvo) => {
      // Com ligação em curso, só traz a janela de volta: nunca troca quem está na linha.
      if (get().chamada) {
        set({ aberta: true, minimizada: false });
        return;
      }
      set({
        ...DISCAR_LIMPO,
        aberta: true,
        minimizada: false,
        canal: alvo && ehRamal(alvo) ? "ramal" : "clientes",
        selecionado: alvo ?? null,
      });
    },
    fechar: () => {
      if (get().chamada) return;
      set({ ...DISCAR_LIMPO, aberta: false, minimizada: false, canal: "clientes" });
    },
    alternarMinimizada: () => set((estado) => ({ minimizada: !estado.minimizada })),
    definirControle: (controle) => set({ controle }),
    definirModoDeGravacao: (modoDeGravacao) => set({ modoDeGravacao }),
    definirLinha: (linha) => set({ linha }),
    receber: (aviso) => {
      const { chamada } = get();
      if (aviso.tipo === "segunda_chamada") {
        set({ segundaChamada: aviso.numero });
        return;
      }
      if (aviso.tipo === "cancelada") {
        if (chamada?.fase === "recebendo") encerrarNaTela("perdida", null);
        return;
      }
      if (chamada) return;
      sequencia += 1;
      set({
        ...DISCAR_LIMPO,
        aberta: true,
        minimizada: false,
        tela: "chamada",
        segundaChamada: null,
        chamada: chamadaNova(alvoDaChamadaRecebida(aviso.numero, aviso.nome), "recebendo", false),
      });
    },
    atender: () => {
      const { chamada, controle } = get();
      if (!chamada || chamada.fase !== "recebendo" || !controle?.atender) return;
      controle.atender(ouvirEventos(sequencia));
    },
    recusar: () => {
      const { chamada, controle } = get();
      if (!chamada || chamada.fase !== "recebendo") return;
      controle?.recusar?.();
      set({ ...DISCAR_LIMPO, chamada: null, aberta: false, minimizada: false, canal: "clientes", segundaChamada: null });
    },
    dispensarSegundaChamada: () => set({ segundaChamada: null }),
    identificarChamador: (alvo) => {
      if (get().chamada?.fase === "recebendo") atualizarChamada({ alvo });
    },

    escolherCanal: (canal) => {
      if (canal !== get().canal) set({ canal, aba: "contatos", busca: "", selecionado: null });
    },
    escolherAba: (aba) => set({ aba }),
    digitarBusca: (texto) => set({ busca: texto, selecionado: null }),
    teclar: (tecla) => set((estado) => ({ busca: estado.busca + tecla, selecionado: null })),
    apagar: () => set((estado) => ({ busca: estado.busca.slice(0, -1), selecionado: null })),
    selecionar: (alvo) => {
      const atual = get().selecionado;
      set({ selecionado: atual && chaveDoAlvo(atual) === chaveDoAlvo(alvo) ? null : alvo });
    },

    ligar: (alvo) => {
      const { controle, chamada, modoDeGravacao } = get();
      const destino = destinoDoAlvo(alvo);
      if (!controle || chamada || !destino) return;
      const gravando = comecaGravando(modoDeGravacao);
      set({
        tela: "chamada",
        minimizada: false,
        fim: null,
        nota: "",
        chamada: chamadaNova(alvo, "chamando", gravando),
      });
      controle.definirGravacao(gravando);
      sequencia += 1;
      controle.discar(destino, ouvirEventos(sequencia));
    },
    desligar: () => {
      const { chamada, controle } = get();
      if (!chamada) return;
      if (chamada.fase === "recebendo") {
        get().recusar();
        return;
      }
      controle?.desligar();
      encerrarNaTela(chamada.fase === "conectada" ? "encerrada" : "nao_atendeu", null);
    },
    alternarMudo: () => {
      const { chamada, controle } = get();
      if (!chamada) return;
      controle?.definirMudo(!chamada.mudo);
      atualizarChamada({ mudo: !chamada.mudo });
    },
    alternarEspera: () => {
      const { chamada, controle } = get();
      if (!chamada || chamada.fase !== "conectada") return;
      controle?.definirEspera(!chamada.espera);
      atualizarChamada({ espera: !chamada.espera });
    },
    alternarGravacao: () => {
      const { chamada, controle, modoDeGravacao } = get();
      if (!chamada || modoDeGravacao === "obrigatoria" || modoDeGravacao === "desligada") return;
      controle?.definirGravacao(!chamada.gravando);
      atualizarChamada({ gravando: !chamada.gravando });
    },
    abrirPainel: (painel) => {
      const { chamada } = get();
      if (!chamada) return;
      if (painel === "transferir" && chamada.fase !== "conectada") return;
      atualizarChamada({ painel });
    },
    teclarDtmf: (tons) => {
      const { chamada, controle } = get();
      const validos = tons.replace(/[^0-9*#]/g, "");
      if (!chamada || !validos) return;
      controle?.enviarDtmf(validos);
      atualizarChamada({ dtmf: (chamada.dtmf + validos).slice(-LIMITE_DTMF) });
    },
    escolherModoDeTransferencia: (modoDeTransferencia) => atualizarChamada({ modoDeTransferencia }),
    transferirPara: (membro) => {
      const { chamada, controle } = get();
      if (!chamada || chamada.fase !== "conectada" || membro.situacao === "offline") return;
      controle?.transferir(membro.ramal, chamada.modoDeTransferencia);
      if (chamada.modoDeTransferencia === "direta") {
        encerrarNaTela("transferida", membro);
        return;
      }
      // Falar antes: o cliente fica em espera enquanto o atendente fala com o colega.
      controle?.definirEspera(true);
      atualizarChamada({ espera: true, painel: null });
    },
    anotar: (texto) => set({ nota: texto }),
    ligarDeNovo: () => {
      const { fim } = get();
      if (fim) get().ligar(fim.alvo);
    },
    concluir: () => {
      const { fim, controle } = get();
      if (!fim) return;
      // Nesta etapa nada é gravado: a demonstração avisa em vez de fingir que salvou.
      if (controle?.modo !== "real") {
        set({ fim: { ...fim, avisoDeDemonstracao: true } });
        return;
      }
      get().fechar();
    },

    registrarObstaculo: (obstaculo) => {
      set((estado) => ({ obstaculos: [...estado.obstaculos, obstaculo] }));
      return () => set((estado) => ({ obstaculos: estado.obstaculos.filter((item) => item !== obstaculo) }));
    },
  };
});
