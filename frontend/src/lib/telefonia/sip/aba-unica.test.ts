import { describe, expect, it, vi } from "vitest";

import { criarEleicaoDaAba, NOME_DA_TRAVA, VezCancelada, type GerenciadorDeTravas } from "./aba-unica";

type Callback = (trava: unknown) => Promise<void> | void;
interface PedidoNaFila {
  callback: Callback;
  resolver: (valor: unknown) => void;
  signal?: AbortSignal;
}

/**
 * Web Locks falso, só o que a eleição usa: uma trava exclusiva por nome, `ifAvailable` e fila com
 * `signal`, como o `LockManager.request` do navegador.
 */
function criarTravasFalsas() {
  let ocupada = false;
  const fila: PedidoNaFila[] = [];

  function proxima() {
    while (fila.length > 0 && !ocupada) {
      const pedido = fila.shift()!;
      if (pedido.signal?.aborted) continue;
      ocupada = true;
      void Promise.resolve(pedido.callback({ name: NOME_DA_TRAVA })).then((valor) => {
        ocupada = false;
        pedido.resolver(valor);
        proxima();
      });
    }
  }

  const travas: GerenciadorDeTravas = {
    request(nome, opcoes, callback) {
      expect(nome).toBe(NOME_DA_TRAVA);
      return new Promise((resolver, rejeitar) => {
        if (opcoes.ifAvailable && ocupada) {
          resolver(callback(null));
          return;
        }
        const pedido: PedidoNaFila = { callback, resolver, signal: opcoes.signal };
        opcoes.signal?.addEventListener("abort", () => {
          const indice = fila.indexOf(pedido);
          if (indice < 0) return;
          fila.splice(indice, 1);
          rejeitar(new DOMException("abortada", "AbortError"));
        });
        fila.push(pedido);
        proxima();
      });
    },
  };
  return { travas, estaOcupada: () => ocupada };
}

describe("eleição da aba que registra", () => {
  it("a primeira aba assume sem esperar", async () => {
    const { travas, estaOcupada } = criarTravasFalsas();
    const aoEsperar = vi.fn();
    await criarEleicaoDaAba(travas).aguardarVez(aoEsperar);
    expect(aoEsperar).not.toHaveBeenCalled();
    expect(estaOcupada()).toBe(true);
  });

  it("a segunda aba avisa que espera e assume quando a primeira libera", async () => {
    const { travas } = criarTravasFalsas();
    const primeira = criarEleicaoDaAba(travas);
    await primeira.aguardarVez(vi.fn());

    const aoEsperar = vi.fn();
    let assumiu = false;
    const vez = criarEleicaoDaAba(travas).aguardarVez(aoEsperar).then(() => {
      assumiu = true;
    });
    await vi.waitFor(() => expect(aoEsperar).toHaveBeenCalledOnce());
    expect(assumiu).toBe(false);

    primeira.liberar();
    await vez;
    expect(assumiu).toBe(true);
  });

  it("liberar quem está na fila cancela a vez e não segura a trava", async () => {
    const { travas, estaOcupada } = criarTravasFalsas();
    const primeira = criarEleicaoDaAba(travas);
    await primeira.aguardarVez(vi.fn());

    const aoEsperar = vi.fn();
    const segunda = criarEleicaoDaAba(travas);
    const vez = segunda.aguardarVez(aoEsperar);
    await vi.waitFor(() => expect(aoEsperar).toHaveBeenCalled());
    segunda.liberar();
    await expect(vez).rejects.toBeInstanceOf(VezCancelada);

    primeira.liberar();
    await vi.waitFor(() => expect(estaOcupada()).toBe(false));
  });

  it("liberar é idempotente e solta a trava", async () => {
    const { travas, estaOcupada } = criarTravasFalsas();
    const eleicao = criarEleicaoDaAba(travas);
    await eleicao.aguardarVez(vi.fn());
    eleicao.liberar();
    eleicao.liberar();
    await vi.waitFor(() => expect(estaOcupada()).toBe(false));
  });

  it("sem Web Locks cada aba registra", async () => {
    const aoEsperar = vi.fn();
    await criarEleicaoDaAba(undefined).aguardarVez(aoEsperar);
    expect(aoEsperar).not.toHaveBeenCalled();
  });
});
