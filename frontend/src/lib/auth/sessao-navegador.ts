"use client";

const CHAVE = "synapse:conta-alterada";
const CHAVE_MANTER_SESSAO = "synapse:login:manter-sessao";

export async function comSessaoExclusiva<T>(acao: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request(CHAVE, acao) : acao();
}

export function avisarAlteracaoDeConta() {
  try {
    localStorage.setItem(CHAVE, crypto.randomUUID());
  } catch {
    // A aba atual ainda troca de sessão por navegação completa.
  }
}

/** Última escolha da caixa "Manter sessão" neste navegador; sem registro ou sem acesso, marcada. */
export function lerManterSessao(): boolean {
  try {
    return localStorage.getItem(CHAVE_MANTER_SESSAO) !== "nao";
  } catch {
    return true;
  }
}

export function lembrarManterSessao(manter: boolean) {
  try {
    localStorage.setItem(CHAVE_MANTER_SESSAO, manter ? "sim" : "nao");
  } catch {
    // Sem armazenamento, a escolha vale só para este login.
  }
}

export function observarAlteracaoDeConta(recarregar: () => void) {
  function tratar(evento: StorageEvent) {
    if (evento.key === CHAVE) recarregar();
  }
  window.addEventListener("storage", tratar);
  return () => window.removeEventListener("storage", tratar);
}
