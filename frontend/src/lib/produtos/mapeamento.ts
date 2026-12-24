import type { AnaliseDaImportacao, Mapeamento, ModoDeImportacao, TipoDeColuna } from "./types";

/** Escolha da pessoa por índice da coluna da planilha; ausente = fica a sugestão do servidor. */
export type Escolhas = Readonly<Record<number, string | null>>;

export function mapeamentoEfetivo(analise: AnaliseDaImportacao, escolhas: Escolhas): Mapeamento[] {
  return analise.cabecalho.map((_, indice) => ({
    indice,
    coluna: indice in escolhas ? escolhas[indice] : analise.sugestao.find((item) => item.indice === indice)?.coluna ?? null,
  }));
}

export function tipoSugerido(analise: AnaliseDaImportacao, indice: number): TipoDeColuna | undefined {
  const tipos = analise.tiposSugeridos;
  if (!tipos) return undefined;
  return (Array.isArray(tipos) ? tipos[indice] : tipos[String(indice)]) ?? undefined;
}

export function exemplosDaColuna(analise: AnaliseDaImportacao, indice: number, quantidade = 3): string[] {
  return analise.amostra.map((linha) => linha[indice]?.trim() ?? "").filter(Boolean).slice(0, quantidade);
}

export type ProblemaDoMapeamento = { tipo: "faltaNome" } | { tipo: "faltaCodigo" } | { tipo: "repetida"; coluna: string };

/** `nome` é obrigatório; atualizar pelo código exige `codigo`; duas colunas da planilha não vão para a mesma. */
export function problemasDoMapeamento(mapeamento: readonly Mapeamento[], modo: ModoDeImportacao): ProblemaDoMapeamento[] {
  const destinos = mapeamento.map(({ coluna }) => coluna).filter((coluna): coluna is string => coluna !== null);
  const problemas: ProblemaDoMapeamento[] = [];
  if (!destinos.includes("nome")) problemas.push({ tipo: "faltaNome" });
  if (modo === "ATUALIZAR_POR_CODIGO" && !destinos.includes("codigo")) problemas.push({ tipo: "faltaCodigo" });
  const repetidas = new Set(destinos.filter((coluna, posicao) => destinos.indexOf(coluna) !== posicao));
  for (const coluna of repetidas) problemas.push({ tipo: "repetida", coluna });
  return problemas;
}
