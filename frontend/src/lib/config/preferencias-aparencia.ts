"use client";

import { useSyncExternalStore } from "react";
import { useAuthStore } from "@/lib/auth/auth-store";
import { useCorDestaquePadrao } from "./cor-destaque-padrao";
import { cores, type CorDeDestaque } from "./cores-de-destaque";

export const temas = ["claro", "escuro", "sistema"] as const;
export { cores };
export const tamanhos = ["compacto", "padrao", "grande"] as const;

/** "empresa" é o ponto de partida de todo usuário: o tema da instância inteiro. */
export const opcoesDeCor = ["empresa", ...cores] as const;
export type OpcaoDeCor = (typeof opcoesDeCor)[number];
/** Qual paleta está em uso: a da instância ou a do Synapse com a cor escolhida. */
export type Paleta = "empresa" | "synapse";

const evento = "synapse:aparencia";
const mediaEscuro = "(prefers-color-scheme: dark)";

function observar(atualizar: () => void) {
  window.addEventListener(evento, atualizar);
  window.addEventListener("storage", atualizar);
  return () => {
    window.removeEventListener(evento, atualizar);
    window.removeEventListener("storage", atualizar);
  };
}

function observarSistema(atualizar: () => void) {
  const media = window.matchMedia?.(mediaEscuro);
  media?.addEventListener?.("change", atualizar);
  return () => media?.removeEventListener?.("change", atualizar);
}

/**
 * Chave antiga de uma preferência, lida só enquanto a nova não existe. `descartado` é o valor antigo
 * que passou a significar o padrão.
 */
type Legado = { nome: string; descartado: string };

function usePreferencia<T extends string>(nome: string, opcoes: readonly T[], padrao: T, legado?: Legado) {
  const usuario = useAuthStore((estado) => estado.usuarioId);
  const prefixo = usuario ? evento + ":" + usuario + ":" : null;
  const chave = prefixo ? prefixo + nome : null;
  const valor = useSyncExternalStore(observar, () => {
    try {
      let gravado = chave ? window.localStorage.getItem(chave) : null;
      if (gravado === null && prefixo && legado) {
        const antigo = window.localStorage.getItem(prefixo + legado.nome);
        if (antigo !== legado.descartado) gravado = antigo;
      }
      return opcoes.find((opcao) => opcao === gravado) ?? padrao;
    } catch {
      return padrao;
    }
  }, () => padrao);

  function definir(proximo: T) {
    if (!chave) return;
    window.localStorage.setItem(chave, proximo);
    window.dispatchEvent(new Event(evento));
  }

  return { valor, definir };
}

export function usePreferenciasAparencia() {
  const tema = usePreferencia("tema", temas, "claro");
  // A chave antiga ("cor") guardava "azul" para quem, na prática, estava no padrão da instância: esse
  // valor vira "empresa". Ler sem regravar faz a conversão valer uma vez só, porque a escolha nova
  // (inclusive Azul) vai para a chave "destaque" e passa a mandar.
  const cor = usePreferencia<OpcaoDeCor>("destaque", opcoesDeCor, "empresa", { nome: "cor", descartado: "azul" });
  const corDaEmpresa = useCorDestaquePadrao();
  const paleta: Paleta = cor.valor === "empresa" ? "empresa" : "synapse";
  const destaque: CorDeDestaque = cor.valor === "empresa" ? corDaEmpresa : cor.valor;
  const tamanho = usePreferencia("tamanho", tamanhos, "padrao");
  const sistemaEscuro = useSyncExternalStore(
    observarSistema,
    () => window.matchMedia?.(mediaEscuro).matches ?? false,
    () => false,
  );

  return { tema, cor, paleta, destaque, tamanho, escuro: tema.valor === "escuro" || (tema.valor === "sistema" && sistemaEscuro) };
}
