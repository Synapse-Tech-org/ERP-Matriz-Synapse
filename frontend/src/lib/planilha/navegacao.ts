/**
 * Navegação pura entre células de uma planilha (Base de conhecimento, Produtos). Sem React: recebe a
 * ordem das linhas e das colunas como estão na tela e devolve a célula de destino, ou `null` na ponta.
 */
export interface PosicaoDaCelula<C extends string = string> {
  id: string;
  coluna: C;
}

/** `proxima`/`anterior` atravessam linhas (Tab); `direita`/`esquerda` ficam na mesma linha (setas). */
export type DirecaoNaPlanilha = "proxima" | "anterior" | "direita" | "esquerda" | "acima" | "abaixo";

interface Tecla {
  key: string;
  shiftKey: boolean;
}

export function celulaVizinha<C extends string>(
  ids: readonly string[],
  colunas: readonly C[],
  atual: PosicaoDaCelula<C>,
  direcao: DirecaoNaPlanilha,
): PosicaoDaCelula<C> | null {
  const linha = ids.indexOf(atual.id);
  const coluna = colunas.indexOf(atual.coluna);
  if (linha < 0 || coluna < 0) return null;
  switch (direcao) {
    case "proxima":
    case "anterior": {
      const plano = linha * colunas.length + coluna + (direcao === "proxima" ? 1 : -1);
      if (plano < 0 || plano >= ids.length * colunas.length) return null;
      return { id: ids[Math.floor(plano / colunas.length)], coluna: colunas[plano % colunas.length] };
    }
    case "direita":
    case "esquerda": {
      const destino = colunas[coluna + (direcao === "direita" ? 1 : -1)];
      return destino === undefined ? null : { id: atual.id, coluna: destino };
    }
    case "acima":
    case "abaixo": {
      const destino = ids[linha + (direcao === "abaixo" ? 1 : -1)];
      return destino === undefined ? null : { id: destino, coluna: atual.coluna };
    }
  }
}

/** Tecla dentro do editor aberto. Enter só navega quando a planilha pede (texto curto). */
export function direcaoNaEdicao(tecla: Tecla, opcoes: { enter: boolean }): DirecaoNaPlanilha | null {
  if (tecla.key === "Tab") return tecla.shiftKey ? "anterior" : "proxima";
  if (opcoes.enter && tecla.key === "Enter") return tecla.shiftKey ? "acima" : "abaixo";
  return null;
}

const SETAS: Record<string, DirecaoNaPlanilha> = {
  ArrowRight: "direita",
  ArrowLeft: "esquerda",
  ArrowUp: "acima",
  ArrowDown: "abaixo",
};

/** Tecla com a célula focada e fechada: as setas andam pela grade. */
export function direcaoNaGrade(tecla: Tecla): DirecaoNaPlanilha | null {
  return SETAS[tecla.key] ?? null;
}

/** Atributo que identifica o botão de uma célula fechada, usado para devolver o foco a ela. */
export function identificadorDaCelula({ id, coluna }: PosicaoDaCelula): string {
  return `${id}:${coluna}`;
}
