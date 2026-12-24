"use client";

import { useMemo, useSyncExternalStore } from "react";

import { useAuthStore } from "@/lib/auth/auth-store";

/** Mesma faixa do `CHECK (largura BETWEEN 60 AND 800)` de `produto_coluna`. */
export const LARGURA_MINIMA = 60;
export const LARGURA_MAXIMA = 800;

const EVENTO = "synapse:produtos:larguras";

export type Larguras = Record<string, number>;

export function limitarLargura(largura: number): number {
  return Math.round(Math.min(LARGURA_MAXIMA, Math.max(LARGURA_MINIMA, largura)));
}

export function lerLarguras(gravado: string | null): Larguras {
  if (!gravado) return {};
  try {
    const valor: unknown = JSON.parse(gravado);
    if (typeof valor !== "object" || valor === null || Array.isArray(valor)) return {};
    return Object.fromEntries(Object.entries(valor)
      .filter((par): par is [string, number] => typeof par[1] === "number" && Number.isFinite(par[1]))
      .map(([chave, largura]) => [chave, limitarLargura(largura)]));
  } catch {
    return {};
  }
}

function observar(atualizar: () => void) {
  window.addEventListener(EVENTO, atualizar);
  window.addEventListener("storage", atualizar);
  return () => {
    window.removeEventListener(EVENTO, atualizar);
    window.removeEventListener("storage", atualizar);
  };
}

/**
 * Largura que cada pessoa deu às colunas, lembrada neste navegador (§3.3). A `largura` da coluna no
 * backend continua sendo o padrão da instância para quem nunca ajustou.
 */
export function useLargurasDasColunas() {
  const usuario = useAuthStore((estado) => estado.usuarioId);
  const chave = usuario ? `${EVENTO}:${usuario}` : null;
  const gravado = useSyncExternalStore(observar, () => {
    try {
      return chave ? window.localStorage.getItem(chave) : null;
    } catch {
      return null;
    }
  }, () => null);
  const larguras = useMemo(() => lerLarguras(gravado), [gravado]);

  function ajustar(coluna: string, largura: number) {
    if (!chave) return;
    try {
      window.localStorage.setItem(chave, JSON.stringify({ ...larguras, [coluna]: limitarLargura(largura) }));
      window.dispatchEvent(new Event(EVENTO));
    } catch {
      // Navegador sem armazenamento local: a coluna volta à largura padrão da instância.
    }
  }

  return { larguras, ajustar };
}
