"use client";

import { useEffect, type RefObject } from "react";

/** Distância do fundo ainda considerada "no fim da conversa". */
const FOLGA_DO_FIM_PX = 4;
/** Tempo sem novo redimensionamento para dar a mudança por encerrada (a sidebar anima em 240ms). */
const ASSENTAMENTO_MS = 250;

type Referencia = { linha: Element; distancia: number };

function distanciaDoTopo(rolagem: Element, linha: Element): number {
  return linha.getBoundingClientRect().top - rolagem.getBoundingClientRect().top;
}

/** As linhas estão em ordem no DOM: a primeira que começa na área visível é a referência. */
function primeiraLinhaVisivel(rolagem: Element): Referencia | null {
  let referencia: Referencia | null = null;
  for (const linha of rolagem.querySelectorAll("[data-index]")) {
    referencia = { linha, distancia: distanciaDoTopo(rolagem, linha) };
    if (referencia.distancia >= 0) break;
  }
  return referencia;
}

/**
 * Sidebar, painel do lead e janela mudam o tamanho da conversa sem a pessoa rolar. O texto
 * reembrulha e o virtualizador sozinho perde o fim: ele ajusta o scrollTop antes de o contêiner
 * crescer, e o navegador corta o valor. Enquanto o tamanho muda, mantém-se o que estava sendo
 * lido: o fim da conversa ou a primeira linha visível.
 */
export function usePosicaoAoRedimensionar(
  rolagemRef: RefObject<HTMLDivElement | null>,
  chaveDaConversa: string,
): void {
  useEffect(() => {
    const rolagem = rolagemRef.current;
    if (!rolagem || typeof ResizeObserver === "undefined") return;

    let largura = rolagem.clientWidth;
    let altura = rolagem.clientHeight;
    let noFim = true;
    let referencia: Referencia | null = null;
    let prazo = 0;
    let quadro: number | null = null;

    const mesmoTamanho = () => rolagem.clientWidth === largura && rolagem.clientHeight === altura;

    const memorizar = () => {
      noFim = rolagem.scrollHeight - rolagem.clientHeight - rolagem.scrollTop <= FOLGA_DO_FIM_PX;
      referencia = noFim ? null : primeiraLinhaVisivel(rolagem);
    };
    const restaurar = () => {
      if (noFim) rolagem.scrollTop = rolagem.scrollHeight;
      else if (referencia?.linha.isConnected) {
        rolagem.scrollTop += distanciaDoTopo(rolagem, referencia.linha) - referencia.distancia;
      }
    };
    const encerrar = () => {
      if (quadro !== null) cancelAnimationFrame(quadro);
      quadro = null;
    };
    // As alturas novas chegam alguns quadros depois da largura: a correção se repete até assentar.
    const acompanhar = () => {
      restaurar();
      if (performance.now() < prazo) {
        quadro = requestAnimationFrame(acompanhar);
        return;
      }
      quadro = null;
      memorizar();
    };
    const aoRolar = () => {
      // Rolagem provocada pelo próprio redimensionamento não é escolha da pessoa.
      if (quadro === null && mesmoTamanho()) memorizar();
    };
    const observador = new ResizeObserver(() => {
      if (mesmoTamanho()) return;
      largura = rolagem.clientWidth;
      altura = rolagem.clientHeight;
      prazo = performance.now() + ASSENTAMENTO_MS;
      if (quadro === null) quadro = requestAnimationFrame(acompanhar);
      restaurar();
    });

    const gestos = ["wheel", "touchstart", "pointerdown"] as const;
    gestos.forEach((gesto) => rolagem.addEventListener(gesto, encerrar, { passive: true }));
    rolagem.addEventListener("scroll", aoRolar, { passive: true });
    observador.observe(rolagem);
    return () => {
      encerrar();
      observador.disconnect();
      gestos.forEach((gesto) => rolagem.removeEventListener(gesto, encerrar));
      rolagem.removeEventListener("scroll", aoRolar);
    };
  }, [rolagemRef, chaveDaConversa]);
}
