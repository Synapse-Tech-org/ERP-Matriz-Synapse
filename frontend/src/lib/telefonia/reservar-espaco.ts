"use client";

import { useEffect, type RefObject } from "react";

import { useJanelaDeLigacao, type Obstaculo } from "./janela-de-ligacao";

/**
 * Marca um elemento que a janela de ligação não pode cobrir (E236 §5): o composer e a barra
 * inferior ficam "abaixo" (a janela sobe), a ficha do lead fica à "direita" (a janela recua).
 * Só registra o elemento na store — não muda nada no DOM de quem chama, com ou sem a flag.
 */
export function useReservarEspacoDaLigacao(ref: RefObject<HTMLElement | null>, lado: Obstaculo["lado"]): void {
  const registrar = useJanelaDeLigacao((estado) => estado.registrarObstaculo);
  useEffect(() => {
    const elemento = ref.current;
    if (!elemento) return;
    return registrar({ elemento, lado });
  }, [ref, lado, registrar]);
}

const MARGEM = 16;
export const DISTANCIA_DA_BORDA = 28;

export interface Deslocamento {
  direita: number;
  baixo: number;
}

interface Retangulo {
  left: number;
  right: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Onde a janela pousa: recua para a esquerda de cada painel à direita visível e sobe acima de
 * cada obstáculo de baixo que fica sob ela na horizontal. Função pura, para testar sem layout.
 */
export function calcularDeslocamento(
  obstaculos: ReadonlyArray<{ lado: Obstaculo["lado"]; retangulo: Retangulo }>,
  tela: { largura: number; altura: number },
  larguraDaJanela: number,
): Deslocamento {
  const visiveis = obstaculos.filter(({ retangulo }) => retangulo.width > 0 && retangulo.height > 0);
  const direita = visiveis
    .filter(({ lado, retangulo }) => lado === "direita" && retangulo.left < tela.largura)
    .reduce((maior, { retangulo }) => Math.max(maior, tela.largura - retangulo.left + MARGEM), DISTANCIA_DA_BORDA);
  const esquerdaDaJanela = tela.largura - direita - larguraDaJanela;
  const direitaDaJanela = tela.largura - direita;
  const baixo = visiveis
    .filter(({ lado, retangulo }) => lado === "abaixo"
      && retangulo.top < tela.altura
      && retangulo.left < direitaDaJanela
      && retangulo.right > esquerdaDaJanela)
    .reduce((maior, { retangulo }) => Math.max(maior, tela.altura - retangulo.top + MARGEM), DISTANCIA_DA_BORDA);
  return { direita, baixo };
}
