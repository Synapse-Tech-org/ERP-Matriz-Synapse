/**
 * Só uma aba registra o ramal (E239). A eleição usa a Web Locks API: a aba que segura a trava registra;
 * as outras esperam na fila do próprio navegador e mostram "Telefone ativo em outra aba". Quando a aba
 * dona fecha, trava ou sai, o navegador solta a trava sozinho e a próxima da fila assume — sem
 * heartbeat nem tempo de espera inventado.
 *
 * Sem Web Locks (navegador antigo), cada aba registra como antes: a central aceita mais de um contato
 * por ramal e toca em todos.
 */
export const NOME_DA_TRAVA = "synapse-crm:telefonia:registro";

export interface EleicaoDaAba {
  /**
   * Resolve quando esta aba pode registrar. `aoEsperar` é chamado se outra aba já está registrada.
   * Rejeita só se `liberar()` for chamado antes da vez chegar.
   */
  aguardarVez(aoEsperar: () => void): Promise<void>;
  /** Solta a trava (ou sai da fila). Idempotente. */
  liberar(): void;
}

/** Subconjunto da `LockManager` usado aqui, para os testes trocarem por uma falsa. */
export interface GerenciadorDeTravas {
  request(
    nome: string,
    opcoes: { ifAvailable?: boolean; signal?: AbortSignal },
    callback: (trava: unknown) => Promise<void> | void,
  ): Promise<unknown>;
}

export class VezCancelada extends Error {
  constructor() {
    super("Eleição da aba cancelada");
    this.name = "VezCancelada";
  }
}

function travasDoNavegador(): GerenciadorDeTravas | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { locks?: GerenciadorDeTravas }).locks;
}

export function criarEleicaoDaAba(travas: GerenciadorDeTravas | undefined = travasDoNavegador()): EleicaoDaAba {
  const cancelamento = new AbortController();
  let soltar: (() => void) | null = null;
  let liberada = false;

  /** Segura a trava até `liberar()`: a promessa devolvida ao navegador só termina aí. */
  function segurar(): Promise<void> {
    return new Promise<void>((resolver) => {
      soltar = resolver;
      if (liberada) resolver();
    });
  }

  return {
    aguardarVez(aoEsperar) {
      if (!travas) return Promise.resolve();
      return new Promise<void>((resolver, rejeitar) => {
        const assumir = () => {
          if (liberada) {
            rejeitar(new VezCancelada());
            return Promise.resolve();
          }
          resolver();
          return segurar();
        };
        void travas.request(NOME_DA_TRAVA, { ifAvailable: true }, (trava) => {
          if (trava) return assumir();
          if (liberada) {
            rejeitar(new VezCancelada());
            return undefined;
          }
          aoEsperar();
          travas
            .request(NOME_DA_TRAVA, { signal: cancelamento.signal }, assumir)
            .catch(() => rejeitar(new VezCancelada()));
          return undefined;
        });
      });
    },
    liberar() {
      liberada = true;
      cancelamento.abort();
      soltar?.();
      soltar = null;
    },
  };
}
