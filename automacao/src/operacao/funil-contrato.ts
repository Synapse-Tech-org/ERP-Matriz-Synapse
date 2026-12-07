export const resultadosEtapa = ["EM_ANDAMENTO", "GANHO", "PERDIDO"] as const;
export type ResultadoEtapa = (typeof resultadosEtapa)[number];
export const limitesEtapa = { nome: 80, ordem: 32767, corVisual: 20, descricao: 1000 } as const;

export interface DadosEtapa {
  nome: string;
  ordem: number;
  corVisual?: string | null;
  resultado?: ResultadoEtapa | null;
  descricao?: string | null;
}

export interface EtapaFunil extends DadosEtapa {
  id: string;
  resultado: ResultadoEtapa;
}

export function podeGerenciarEtapas(papel: string | undefined): boolean {
  return papel === "ADMINISTRADOR" || papel === "GESTOR";
}
