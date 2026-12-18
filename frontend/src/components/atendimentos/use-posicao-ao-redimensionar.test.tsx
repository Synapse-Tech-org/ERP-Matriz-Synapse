import { render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePosicaoAoRedimensionar } from "./use-posicao-ao-redimensionar";

let redimensionar: () => void = () => {};

class ObservadorFalso {
  constructor(callback: () => void) {
    redimensionar = callback;
  }
  observe() {}
  disconnect() {}
}

/** jsdom não tem layout: a geometria da área de rolagem e das linhas é declarada aqui. */
const caixa = { largura: 600, altura: 500, conteudo: 2000, topo: 0 };
/** Posição de cada linha dentro do conteúdo rolável. */
let linhas: Array<{ inicio: number; altura: number }> = [];
const virtualizador: { shouldAdjustScrollPositionOnItemSizeChange?: (...argumentos: never[]) => boolean } = {};

function Lista() {
  const rolagemRef = useRef<HTMLDivElement>(null);
  usePosicaoAoRedimensionar(rolagemRef, "conversa", virtualizador);
  return (
    <div ref={(el) => {
      rolagemRef.current = el;
      if (!el || Object.getOwnPropertyDescriptor(el, "scrollTop")) return;
      Object.defineProperties(el, {
        clientWidth: { get: () => caixa.largura },
        clientHeight: { get: () => caixa.altura },
        scrollHeight: { get: () => caixa.conteudo },
        scrollTop: { get: () => caixa.topo, set: (valor: number) => { caixa.topo = valor; } },
      });
    }} data-testid="rolagem">
      {linhas.map((_, indice) => (
        <div key={indice} data-index={indice} ref={(el) => {
          // A linha anda junto com a rolagem, como no navegador.
          if (el) el.getBoundingClientRect = () => {
            const { inicio, altura } = linhas[indice];
            return { top: inicio - caixa.topo, bottom: inicio + altura - caixa.topo, height: altura } as DOMRect;
          };
        }} />
      ))}
      <textarea aria-label="campo" />
    </div>
  );
}

function montar(topo: number, posicoes = [{ inicio: topo + 40, altura: 100 }]) {
  Object.assign(caixa, { largura: 600, altura: 500, conteudo: 2000, topo });
  linhas = posicoes;
  const tela = render(<Lista />);
  const rolagem = tela.getByTestId("rolagem");
  rolagem.dispatchEvent(new Event("scroll"));
  return { ...tela, rolagem };
}

const distanciaDaLinha = (indice: number) => linhas[indice].inicio - caixa.topo;

const teclar = (alvo: Element, key: string) =>
  alvo.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

describe("posição da conversa quando a área muda de tamanho (E256)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    vi.stubGlobal("ResizeObserver", ObservadorFalso);
    delete virtualizador.shouldAdjustScrollPositionOnItemSizeChange;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("quem está no fim continua no fim, mesmo que o conteúdo só cresça depois", () => {
    montar(1500);

    caixa.largura = 400;
    redimensionar();
    caixa.conteudo = 2600;
    vi.advanceTimersByTime(50);

    expect(caixa.topo).toBe(2600);
  });

  it("quem está no meio mantém a mesma linha na mesma altura", () => {
    montar(700);

    caixa.largura = 400;
    linhas[0].inicio += 120;
    redimensionar();
    vi.advanceTimersByTime(50);

    expect(caixa.topo).toBe(820);
  });

  it("ancora a mensagem cortada pelo topo e preserva a fração que já tinha passado", () => {
    montar(1000, [
      { inicio: 700, altura: 200 },
      { inicio: 976, altura: 200 },
      { inicio: 1176, altura: 100 },
    ]);

    caixa.largura = 400;
    linhas = [linhas[0], { inicio: 976, altura: 300 }, { inicio: 1276, altura: 100 }];
    redimensionar();
    vi.advanceTimersByTime(50);

    expect(distanciaDaLinha(1)).toBe(-36);
  });

  it("atualiza a memória quando a geometria muda sem rolagem (mídia que termina de carregar)", () => {
    const { rerender } = montar(700);

    linhas[0].inicio += 760;
    rerender(<Lista />);
    caixa.largura = 400;
    redimensionar();
    vi.advanceTimersByTime(50);

    expect(caixa.topo).toBe(700);
  });

  it("corrige a posição no mesmo quadro em que as linhas são redesenhadas", () => {
    const { rerender } = montar(700);

    caixa.largura = 400;
    redimensionar();
    linhas[0].inicio += 120;
    rerender(<Lista />);

    expect(caixa.topo).toBe(820);
  });

  it("assume o ajuste de rolagem do virtualizador só enquanto o tamanho muda", () => {
    montar(700);

    caixa.largura = 400;
    redimensionar();
    expect(virtualizador.shouldAdjustScrollPositionOnItemSizeChange?.()).toBe(false);
    vi.advanceTimersByTime(500);

    expect(virtualizador.shouldAdjustScrollPositionOnItemSizeChange).toBeUndefined();
  });

  it("não mexe na rolagem quando o tamanho da área não mudou", () => {
    montar(700);

    linhas[0].inicio += 120;
    redimensionar();
    vi.advanceTimersByTime(50);

    expect(caixa.topo).toBe(700);
  });

  it.each([
    ["a roda do mouse", (alvo: Element) => alvo.dispatchEvent(new Event("wheel"))],
    ["o teclado", (alvo: Element) => teclar(alvo, "PageUp")],
    ["o teclado com o foco fora da conversa", () => teclar(document.body, "Home")],
  ])("solta a rolagem quando a pessoa usa %s, mesmo com a área ainda mudando", (_, gesto) => {
    const { rolagem } = montar(1500);

    caixa.largura = 500;
    redimensionar();
    vi.advanceTimersByTime(40);
    gesto(rolagem);
    caixa.topo = 900;
    caixa.largura = 400;
    redimensionar();
    vi.advanceTimersByTime(500);

    expect(caixa.topo).toBe(900);
    expect(virtualizador.shouldAdjustScrollPositionOnItemSizeChange).toBeUndefined();
  });

  it("não solta a rolagem por causa de tecla digitada em um campo", () => {
    const { getByRole } = montar(1500);

    caixa.largura = 400;
    redimensionar();
    teclar(getByRole("textbox"), "ArrowUp");
    caixa.conteudo = 2600;
    vi.advanceTimersByTime(50);

    expect(caixa.topo).toBe(2600);
  });
});
