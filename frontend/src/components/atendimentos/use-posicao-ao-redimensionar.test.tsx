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

/** jsdom não tem layout: a geometria da área de rolagem e de uma linha é declarada aqui. */
const caixa = { largura: 600, altura: 500, conteudo: 2000, topo: 0, linha: 0 };

function Lista() {
  const rolagemRef = useRef<HTMLDivElement>(null);
  usePosicaoAoRedimensionar(rolagemRef, "conversa");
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
      <div data-index="0" ref={(el) => {
        // A linha anda junto com a rolagem, como no navegador.
        if (el) el.getBoundingClientRect = () => ({ top: caixa.linha - caixa.topo }) as DOMRect;
      }} />
    </div>
  );
}

function montar(topo: number) {
  Object.assign(caixa, { largura: 600, altura: 500, conteudo: 2000, topo, linha: topo + 40 });
  const { getByTestId } = render(<Lista />);
  const rolagem = getByTestId("rolagem");
  rolagem.dispatchEvent(new Event("scroll"));
  return rolagem;
}

describe("posição da conversa quando a área muda de tamanho (E256)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    vi.stubGlobal("ResizeObserver", ObservadorFalso);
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
    caixa.linha += 120;
    redimensionar();
    vi.advanceTimersByTime(50);

    expect(caixa.topo).toBe(820);
  });

  it("não mexe na rolagem quando o tamanho da área não mudou", () => {
    montar(700);

    caixa.linha += 120;
    redimensionar();
    vi.advanceTimersByTime(50);

    expect(caixa.topo).toBe(700);
  });

  it("solta a rolagem assim que a pessoa rola durante a mudança", () => {
    const rolagem = montar(1500);

    caixa.largura = 400;
    redimensionar();
    rolagem.dispatchEvent(new Event("wheel"));
    caixa.topo = 900;
    vi.advanceTimersByTime(500);

    expect(caixa.topo).toBe(900);
  });
});
