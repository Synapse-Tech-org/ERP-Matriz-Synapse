import type { Larguras } from "@/lib/produtos/use-larguras-das-colunas";
import type { ColunaDoProduto, TipoDeColuna } from "@/lib/produtos/types";

/** Colunas da tela que não vêm do catálogo: seleção, foto, ativo e situação da gravação. */
export const LARGURA_MARCAR = 44;
export const LARGURA_FOTO = 60;
export const LARGURA_ATIVO = 76;
export const LARGURA_SITUACAO = 120;

/** Padrão de quem nunca ajustou e de coluna sem `largura` na instância. */
const LARGURA_PADRAO: Record<TipoDeColuna, number> = {
  TEXTO: 180,
  TEXTO_LONGO: 280,
  NUMERO: 110,
  MOEDA: 130,
  SIM_NAO: 100,
  LISTA: 160,
  URL: 220,
};
const LARGURA_PADRAO_DA_CHAVE: Record<string, number> = { nome: 260, codigo: 130 };

export interface ColunaDaTabela {
  chave: string;
  rotulo: string;
  tipo: TipoDeColuna;
  opcoes: string[] | null;
  origem: "MANUAL" | "ERP";
  largura: number;
  /** Foto e nome ficam presos à esquerda ao rolar de lado. */
  fixaNaTela: boolean;
  esquerda?: number;
}

/** Colunas ativas na ordem da instância; o nome vem sempre primeiro, preso à esquerda. */
export function colunasDaTabela(colunas: readonly ColunaDoProduto[], larguras: Larguras): ColunaDaTabela[] {
  const ativas = colunas.filter((coluna) => coluna.ativa).sort((a, b) => a.ordem - b.ordem);
  const ordenadas = [...ativas.filter((coluna) => coluna.chave === "nome"), ...ativas.filter((coluna) => coluna.chave !== "nome")];
  return ordenadas.map((coluna) => {
    const nome = coluna.chave === "nome";
    return {
      chave: coluna.chave,
      rotulo: coluna.rotulo,
      tipo: coluna.tipo,
      opcoes: coluna.opcoes,
      origem: coluna.origem,
      largura: larguras[coluna.chave] ?? coluna.largura ?? LARGURA_PADRAO_DA_CHAVE[coluna.chave] ?? LARGURA_PADRAO[coluna.tipo],
      fixaNaTela: nome,
      ...(nome && { esquerda: LARGURA_MARCAR + LARGURA_FOTO }),
    };
  });
}

export function gradeDaTabela(colunas: readonly ColunaDaTabela[]): string {
  return [LARGURA_MARCAR, LARGURA_FOTO, ...colunas.map((coluna) => coluna.largura), LARGURA_ATIVO, LARGURA_SITUACAO]
    .map((largura) => `${largura}px`).join(" ");
}

export function larguraDaTabela(colunas: readonly ColunaDaTabela[]): number {
  return LARGURA_MARCAR + LARGURA_FOTO + LARGURA_ATIVO + LARGURA_SITUACAO
    + colunas.reduce((soma, coluna) => soma + coluna.largura, 0);
}
