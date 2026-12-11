import type { NomeIconeFrontendV2 } from "@/components/shell/icone-frontend-v2";
import type { Textos } from "@/lib/config/schema";

import type { ContagensOperacionais, FiltroOperacional, LinhaOperacional, SinalOperacional } from "./painel-operacional";
import type { VisaoAtendimento } from "./types";

/** Uma linha da janela Filtros. `indisponivel` traz o motivo: a linha aparece, mas não filtra. */
export type OpcaoDeFiltro = {
  chave: string;
  rotulo: string;
  icone?: NomeIconeFrontendV2;
  pessoa?: { id: string; fotoUrl?: string | null };
  contagem?: number;
  ativo: boolean;
  indisponivel?: string;
  aoEscolher: () => void;
};

/** Recortes da fila que a janela oferece como "Situação" (status no servidor: EM_IA e EM_ATENDIMENTO). */
export type RecorteDaJanela = "POTENCIAIS" | "ATIVOS";
export type SinalDaJanela = Exclude<SinalOperacional, "TODOS">;

export type AcoesDaJanela = {
  recorte: (recorte: RecorteDaJanela | null) => void;
  sinal: (sinal: SinalDaJanela | null) => void;
  atendente: (id: string | null, nome?: string) => void;
  entrada: (ligar: boolean) => void;
};

export type EntradaDaJanela = {
  textos: Pick<Textos, "atendimentos" | "painelOperacional">;
  /** Com o painel operacional, a fila vem do endpoint que filtra por sinal e entrada. */
  operacional: boolean;
  filtro: FiltroOperacional | null | undefined;
  totais: ContagensOperacionais | null;
  limiteMinutos: number | undefined;
  equipe: readonly LinhaOperacional[];
  visao: VisaoAtendimento;
  abas: readonly VisaoAtendimento[];
  contagensLegadas: Partial<Record<VisaoAtendimento, number>> | undefined;
  atendentesLegados: readonly (readonly [string, string])[];
  atendenteLegadoAtivo: string | null;
  acoes: AcoesDaJanela;
  /** Ausente com a fila "aguardando humano" desligada: a janela não ganha a linha. */
  aguardandoHumano?: { ativo: boolean; aoAlternar: () => void };
};

export type OpcoesDaJanela = { situacoes: OpcaoDeFiltro[]; atendentes: OpcaoDeFiltro[] };

const NADA = () => undefined;

/**
 * Traduz os filtros que já existem para as linhas do mockup. Nada aqui cria filtro novo: o que o
 * servidor não filtra aparece desabilitado, com o motivo (E236 §6).
 */
export function opcoesDaJanelaDeFiltros(entrada: EntradaDaJanela): OpcoesDaJanela {
  return { situacoes: situacoes(entrada), atendentes: atendentes(entrada) };
}

function situacoes(e: EntradaDaJanela): OpcaoDeFiltro[] {
  const t = e.textos.atendimentos.janelaFiltros;
  const p = e.textos.painelOperacional;
  const sinalAtivo = e.operacional ? e.filtro?.sinal : undefined;
  const rotuloSemResposta = e.limiteMinutos !== undefined
    ? p.semResposta.replace("{minutos}", String(e.limiteMinutos))
    : t.semRespostaGenerico;

  const porSinal = (sinal: SinalDaJanela, rotulo: string, icone: NomeIconeFrontendV2, contagem: number | undefined): OpcaoDeFiltro => ({
    chave: `sinal-${sinal}`, rotulo, icone,
    contagem: e.operacional ? contagem : undefined,
    ativo: sinalAtivo === sinal,
    indisponivel: e.operacional ? undefined : t.semPainel,
    aoEscolher: () => e.acoes.sinal(sinalAtivo === sinal ? null : sinal),
  });
  const porRecorte = (recorte: RecorteDaJanela, rotulo: string, icone: NomeIconeFrontendV2): OpcaoDeFiltro => {
    const ativo = e.operacional ? e.filtro?.recorte === recorte : e.visao === recorte;
    return {
      chave: `recorte-${recorte}`, rotulo, icone, ativo,
      contagem: e.operacional ? e.totais?.[recorte === "ATIVOS" ? "ativos" : "potenciais"] : e.contagensLegadas?.[recorte],
      indisponivel: e.operacional || e.abas.includes(recorte) ? undefined : t.semPerfil,
      aoEscolher: () => e.acoes.recorte(ativo ? null : recorte),
    };
  };
  const semSuporte = (chave: string, rotulo: string, icone: NomeIconeFrontendV2): OpcaoDeFiltro => ({
    chave, rotulo, icone, ativo: false, indisponivel: t.semSuporte, aoEscolher: NADA,
  });
  const filaDeEspera: OpcaoDeFiltro[] = e.aguardandoHumano
    ? [{ chave: "aguardando-humano", rotulo: t.aguardandoHumano, icone: "time-line",
        ativo: e.aguardandoHumano.ativo, aoEscolher: e.aguardandoHumano.aoAlternar }]
    : [];

  return [
    porSinal("NOVAS", p.novas, "message-3-line", e.totais?.novasConversas),
    porSinal("SEM_RESPOSTA", rotuloSemResposta, "alarm-line", e.totais?.semResposta),
    porRecorte("POTENCIAIS", t.emIa, "robot-2-line"),
    ...filaDeEspera,
    porRecorte("ATIVOS", t.humano, "user-voice-line"),
    semSuporte("esquecidos", t.esquecidos, "alarm-warning-line"),
    semSuporte("novos-hoje", t.novosHoje, "user-add-line"),
  ];
}

function atendentes(e: EntradaDaJanela): OpcaoDeFiltro[] {
  const p = e.textos.painelOperacional;
  if (!e.operacional) {
    const fila: OpcaoDeFiltro = {
      chave: "entrada", rotulo: p.entrada, pessoa: { id: "entrada" }, ativo: false,
      indisponivel: e.textos.atendimentos.janelaFiltros.semPainel, aoEscolher: NADA,
    };
    return [fila, ...e.atendentesLegados.map(([id, nome]): OpcaoDeFiltro => {
      const ativo = e.atendenteLegadoAtivo === id;
      return { chave: id, rotulo: nome, pessoa: { id }, ativo, aoEscolher: () => e.acoes.atendente(ativo ? null : id, nome) };
    })];
  }
  const filaAtiva = e.filtro?.entrada === true;
  const fila: OpcaoDeFiltro = {
    chave: "entrada", rotulo: p.entrada, pessoa: { id: "entrada" }, ativo: filaAtiva,
    contagem: e.equipe.find((linha) => linha.entrada)?.contagens.emAberto,
    aoEscolher: () => e.acoes.entrada(!filaAtiva),
  };
  const pessoas = e.equipe.flatMap((linha): OpcaoDeFiltro[] => {
    const { atendenteId, nome } = linha;
    if (!atendenteId || !nome) return [];
    const ativo = e.filtro?.atendenteId === atendenteId;
    return [{
      chave: atendenteId, rotulo: nome, pessoa: { id: atendenteId, fotoUrl: linha.fotoUrl },
      contagem: linha.contagens.emAberto, ativo,
      aoEscolher: () => e.acoes.atendente(ativo ? null : atendenteId, nome),
    }];
  });
  return [fila, ...pessoas];
}

