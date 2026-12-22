import type { ColunaDoProduto } from "./types";

/** Ativas por `ordem`, com as fixas (nome, código) sempre no topo; depois as desativadas. */
export function separarColunas(colunas: readonly ColunaDoProduto[]) {
  const porOrdem = [...colunas].sort((a, b) => a.ordem - b.ordem);
  return {
    fixas: porOrdem.filter((coluna) => coluna.ativa && coluna.fixa),
    moveis: porOrdem.filter((coluna) => coluna.ativa && !coluna.fixa),
    inativas: porOrdem.filter((coluna) => !coluna.ativa),
  };
}

/** Move `id` para a posição `destino` (índice na lista final). Fora da lista, devolve a mesma ordem. */
export function mover(ids: readonly string[], id: string, destino: number): string[] {
  const origem = ids.indexOf(id);
  if (origem < 0 || destino < 0 || destino >= ids.length || origem === destino) return [...ids];
  const resto = ids.filter((item) => item !== id);
  return [...resto.slice(0, destino), id, ...resto.slice(destino)];
}
