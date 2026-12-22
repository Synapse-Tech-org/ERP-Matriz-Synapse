"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import {
  celulaVizinha, direcaoNaEdicao, direcaoNaGrade, identificadorDaCelula, type PosicaoDaCelula,
} from "./navegacao";

interface Grade<C extends string> {
  /** Linhas na ordem em que aparecem na tela (já filtradas). */
  ids: readonly string[];
  colunas: readonly C[];
  /** Enter e Shift+Enter descem e sobem no editor aberto. A FAQ não usa: lá Enter quebra linha. */
  enter?: boolean;
  /** Lista virtualizada: rola até a linha antes de abrir ou focar uma célula dela. */
  rolarAte?: (indice: number) => void;
}

/**
 * Célula em edição e foco de uma planilha. Tab e Shift+Tab andam entre as células abertas e, nas
 * pontas, deixam a tecla seguir e sair da planilha; Esc fecha e devolve o foco ao botão da célula.
 * As setas (fora da edição) e o Enter são opcionais.
 */
export function useNavegacaoDaPlanilha<C extends string>() {
  const [celula, setCelula] = useState<PosicaoDaCelula<C> | null>(null);
  const folha = useRef<HTMLDivElement>(null);
  /** Célula a focar assim que o botão dela existir (depois de fechar a edição ou de rolar a lista). */
  const focoPendente = useRef<PosicaoDaCelula<C> | null>(null);

  function focar(posicao: PosicaoDaCelula<C>): boolean {
    const alvo = folha.current?.querySelector<HTMLElement>(`[data-celula="${identificadorDaCelula(posicao)}"]`);
    alvo?.focus();
    return Boolean(alvo);
  }

  useEffect(() => {
    const alvo = focoPendente.current;
    if (alvo && focar(alvo)) focoPendente.current = null;
  });

  function teclado({ ids, colunas, enter = false, rolarAte }: Grade<C>) {
    const indice = (id: string) => ids.indexOf(id);
    return {
      /** Tecla no editor aberto da célula `atual`. */
      naEdicao(evento: KeyboardEvent, atual: PosicaoDaCelula<C>) {
        if (evento.key === "Escape") {
          evento.preventDefault();
          focoPendente.current = atual;
          setCelula(null);
          return;
        }
        const direcao = direcaoNaEdicao(evento, { enter });
        if (!direcao) return;
        const proxima = celulaVizinha(ids, colunas, atual, direcao);
        if (proxima) {
          evento.preventDefault();
          rolarAte?.(indice(proxima.id));
        } else if (evento.key === "Enter") {
          evento.preventDefault();
          focoPendente.current = atual;
        }
        // Tab nas pontas segue o caminho normal e sai da planilha.
        setCelula(proxima);
      },
      /** Tecla no botão de uma célula fechada: as setas movem o foco pela grade. */
      naGrade(evento: KeyboardEvent, atual: PosicaoDaCelula<C>) {
        const direcao = direcaoNaGrade(evento);
        const destino = direcao && celulaVizinha(ids, colunas, atual, direcao);
        if (!destino) return;
        evento.preventDefault();
        rolarAte?.(indice(destino.id));
        if (!focar(destino)) focoPendente.current = destino;
      },
    };
  }

  return { celula, editar: setCelula, folha, teclado };
}
