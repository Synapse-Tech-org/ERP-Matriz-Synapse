export interface EtapaFunil {
  id: string;
  nome: string;
  ordem: number;
  resultado: string;
  descricao?: string;
}

export interface CandidatoFunil {
  leadId: string;
  atendimentoId: string;
  etapaAtualId: string | null;
  entradaId: string;
  ultimaIaId: string;
  ultimaIaEm: string;
}

export interface MensagemFunil {
  id: string;
  remetenteTipo: string;
  tipo: string;
  conteudo: string;
  enviadoEm: string;
}

export interface PoliticaFunil {
  habilitada: boolean;
  inatividadeMinutos: number;
}

export interface FonteFunil {
  pagina(apos: string | null, inatividadeMinutos: number, limite: number): Promise<CandidatoFunil[]>;
  contexto(candidato: CandidatoFunil, inatividadeMinutos: number): Promise<MensagemFunil[] | null>;
}

export interface CrmFunil {
  politica(): Promise<PoliticaFunil>;
  catalogo(): Promise<EtapaFunil[]>;
  gravarEtapa(leadId: string, etapaId: string, chave: string): Promise<boolean>;
}

export type DecisaoFunil = { etapaId: string } | "SEM_EVIDENCIA" | "ESCOLHA_AMBIGUA" | "ETAPA_JA_ATUAL" | "SEM_TEXTO";

export interface ClassificadorFunil {
  classificar(etapaAtualId: string | null, catalogo: readonly EtapaFunil[],
    mensagens: readonly MensagemFunil[]): Promise<DecisaoFunil>;
}
