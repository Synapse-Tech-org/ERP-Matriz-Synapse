"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

/** Distância do fundo ainda considerada "no fim da conversa". */
const FOLGA_DO_FIM_PX = 4;
/** Tempo sem novo redimensionamento para dar a mudança por encerrada (a sidebar anima em 240ms). */
const ASSENTAMENTO_MS = 250;
const GESTOS_NA_CONVERSA = ["wheel", "touchstart", "pointerdown"] as const;
const TECLAS_DE_ROLAGEM = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);

/** Parte do virtualizador que o hook assume enquanto a área muda de tamanho. */
type AjusteDoVirtualizador = { shouldAdjustScrollPositionOnItemSizeChange?: (...argumentos: never[]) => boolean };
type Referencia = { linha: Element; distancia: number; altura: number };

const nuncaAjustar = () => false;

function distanciaDoTopo(rolagem: Element, linha: Element): number {
  return linha.getBoundingClientRect().top - rolagem.getBoundingClientRect().top;
}

/** As linhas estão em ordem no DOM: a primeira cujo fundo passa do topo é a que está sendo lida. */
function linhaDeReferencia(rolagem: Element): Referencia | null {
  const topo = rolagem.getBoundingClientRect().top;
  for (const linha of rolagem.querySelectorAll("[data-index]")) {
    const caixa = linha.getBoundingClientRect();
    if (caixa.bottom > topo) return { linha, distancia: caixa.top - topo, altura: caixa.height };
  }
  return null;
}

/** Linha cortada pelo topo: o texto reembrulha, então preserva-se a fração já passada, não os pixels. */
function distanciaDesejada({ linha, distancia, altura }: Referencia): number {
  if (distancia >= 0 || altura === 0) return distancia;
  return (distancia * linha.getBoundingClientRect().height) / altura;
}

function ehTeclaDeRolagem({ key, target }: KeyboardEvent): boolean {
  if (!TECLAS_DE_ROLAGEM.has(key)) return false;
  return !(target instanceof Element && target.closest("input, textarea, [contenteditable=true]"));
}

/** Guarda o que está sendo lido (o fim da conversa ou a linha do topo) e devolve a rolagem a ele. */
function memoriaDaPosicao(rolagem: Element) {
  let noFim = true;
  let referencia: Referencia | null = null;
  return {
    memorizar() {
      noFim = rolagem.scrollHeight - rolagem.clientHeight - rolagem.scrollTop <= FOLGA_DO_FIM_PX;
      referencia = noFim ? null : linhaDeReferencia(rolagem);
    },
    restaurar() {
      if (noFim) rolagem.scrollTop = rolagem.scrollHeight;
      else if (referencia?.linha.isConnected) {
        rolagem.scrollTop += distanciaDoTopo(rolagem, referencia.linha) - distanciaDesejada(referencia);
      }
    },
  };
}

/**
 * Sidebar, painel do lead e janela mudam o tamanho da conversa sem a pessoa rolar. O texto
 * reembrulha e o virtualizador sozinho perde o ponto: ele ajusta o scrollTop antes de o contêiner
 * crescer e de as linhas serem reposicionadas. Enquanto o tamanho muda, mantém-se o que estava
 * sendo lido.
 */
export function usePosicaoAoRedimensionar(
  rolagemRef: RefObject<HTMLDivElement | null>,
  chaveDaConversa: string,
  virtualizador: AjusteDoVirtualizador,
): void {
  const aoRedesenhar = useRef<() => void>(() => {});

  useEffect(() => {
    const rolagem = rolagemRef.current;
    if (!rolagem || typeof ResizeObserver === "undefined") return;

    const { memorizar, restaurar } = memoriaDaPosicao(rolagem);
    let largura = rolagem.clientWidth;
    let altura = rolagem.clientHeight;
    let prazo = 0;
    let quadro: number | null = null;
    // A pessoa assumiu a rolagem: a mudança em curso não é mais corrigida.
    let solto = false;

    const mesmoTamanho = () => rolagem.clientWidth === largura && rolagem.clientHeight === altura;

    const encerrar = () => {
      if (quadro !== null) cancelAnimationFrame(quadro);
      quadro = null;
      virtualizador.shouldAdjustScrollPositionOnItemSizeChange = undefined;
    };
    const soltar = () => {
      solto = true;
      encerrar();
    };
    // As alturas novas chegam alguns quadros depois da largura: a correção se repete até assentar.
    const acompanhar = () => {
      restaurar();
      if (performance.now() < prazo) {
        quadro = requestAnimationFrame(acompanhar);
        return;
      }
      encerrar();
      memorizar();
    };
    const memorizarSeParado = () => {
      // Rolagem provocada pelo próprio redimensionamento não é escolha da pessoa.
      if (quadro === null && mesmoTamanho()) memorizar();
    };
    const observador = new ResizeObserver(() => {
      if (mesmoTamanho()) return;
      largura = rolagem.clientWidth;
      altura = rolagem.clientHeight;
      const agora = performance.now();
      if (agora >= prazo) solto = false;
      prazo = agora + ASSENTAMENTO_MS;
      if (solto) return;
      virtualizador.shouldAdjustScrollPositionOnItemSizeChange = nuncaAjustar;
      if (quadro === null) quadro = requestAnimationFrame(acompanhar);
      restaurar();
    });
    const aoTeclar = (evento: KeyboardEvent) => {
      if (ehTeclaDeRolagem(evento)) soltar();
    };

    // Linhas medidas, mídia carregada e mensagens novas mudam a geometria sem rolagem.
    aoRedesenhar.current = () => (quadro === null ? memorizarSeParado() : restaurar());
    GESTOS_NA_CONVERSA.forEach((gesto) => rolagem.addEventListener(gesto, soltar, { passive: true }));
    // O teclado rola a conversa mesmo com o foco fora dela.
    document.addEventListener("keydown", aoTeclar);
    rolagem.addEventListener("scroll", memorizarSeParado, { passive: true });
    observador.observe(rolagem);
    return () => {
      encerrar();
      aoRedesenhar.current = () => {};
      observador.disconnect();
      GESTOS_NA_CONVERSA.forEach((gesto) => rolagem.removeEventListener(gesto, soltar));
      document.removeEventListener("keydown", aoTeclar);
      rolagem.removeEventListener("scroll", memorizarSeParado);
    };
  }, [rolagemRef, chaveDaConversa, virtualizador]);

  // Antes da pintura: o quadro em que o virtualizador reposiciona as linhas já sai corrigido.
  useLayoutEffect(() => {
    aoRedesenhar.current();
  });
}
