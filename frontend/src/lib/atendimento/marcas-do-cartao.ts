"use client";

import { useMemo } from "react";
import { useQuery, type QueryClient } from "@tanstack/react-query";

import { useAuthStore } from "@/lib/auth/auth-store";
import { useCapacidades } from "@/lib/gestao/use-capacidades";

import { listarAtendimentosSilenciados, type MarcaDoCartao } from "./api";
import type { MarcasDoCartao } from "./types";

/** Sob `["atendimentos"]`: toda revalidação ampla da lista (e o aviso de outra aba) também relê os silenciados. */
export const CHAVE_SILENCIADOS = ["atendimentos", "silenciados"] as const;

type ItemComMarcas = MarcasDoCartao & {
  tipo?: string;
  atendimentoId?: string | null;
  atendimentoAtivoId?: string | null;
  leadId?: string | null;
  naoLidas?: number;
};

/** O atendimento sobre o qual a marca vale: o que o card abre. */
export function alvoDoCartao(item: { atendimentoId: string; atendimentoAtivoId?: string | null }): string {
  return item.atendimentoAtivoId ?? item.atendimentoId;
}

function correspondeAoAlvo(item: ItemComMarcas, atendimentoId: string): boolean {
  return item.tipo !== "EQUIPE_INTERNA"
    && (item.atendimentoAtivoId === atendimentoId || (!item.atendimentoAtivoId && item.atendimentoId === atendimentoId));
}

/** Aplica a todas as listas em cache (inbox paginada, fila operacional e lista simples) — o mesmo formato das três. */
function atualizarItens(cache: QueryClient, deveAlterar: (item: ItemComMarcas) => boolean,
  alterar: (item: ItemComMarcas) => ItemComMarcas): void {
  cache.setQueriesData({ queryKey: ["atendimentos"] }, (atual: unknown) => {
    if (!atual || typeof atual !== "object") return atual;
    const mapear = (item: unknown) => item && typeof item === "object" && deveAlterar(item as ItemComMarcas)
      ? alterar(item as ItemComMarcas) : item;
    if (Array.isArray(atual)) return atual.map(mapear);
    if ("pages" in atual && Array.isArray((atual as { pages: unknown }).pages)) {
      const infinito = atual as { pages: { itens?: unknown[] }[] };
      return {
        ...infinito,
        pages: infinito.pages.map((pagina) => pagina && Array.isArray(pagina.itens)
          ? { ...pagina, itens: pagina.itens.map(mapear) } : pagina),
      };
    }
    return atual;
  });
}

/** Otimista: o card muda na hora; a revalidação da lista confirma ou desfaz. */
export function aplicarMarcaNoCache(cache: QueryClient, atendimentoId: string, marca: MarcaDoCartao, ligada: boolean) {
  atualizarItens(cache, (item) => correspondeAoAlvo(item, atendimentoId), (item) => {
    if (marca === "fixado") return { ...item, fixado: ligada, fixadoEm: ligada ? new Date().toISOString() : null };
    if (marca === "silenciado") return { ...item, silenciado: ligada };
    // "Marcar como lida" é a leitura completa: zera o contador pessoal junto com a marca.
    return ligada ? { ...item, marcadaNaoLida: true } : { ...item, marcadaNaoLida: false, naoLidas: 0 };
  });
  if (marca === "silenciado") {
    cache.setQueriesData<string[]>({ queryKey: CHAVE_SILENCIADOS }, (atuais) => {
      const conjunto = new Set(atuais ?? []);
      if (ligada) conjunto.add(atendimentoId);
      else conjunto.delete(atendimentoId);
      return [...conjunto];
    });
  }
}

/** Abrir a conversa apaga o ponto de não lida (o POST /leitura faz o mesmo no servidor). */
export function limparMarcaDeNaoLidaDoLead(cache: QueryClient, leadId: string): void {
  atualizarItens(cache, (item) => item.tipo !== "EQUIPE_INTERNA" && item.leadId === leadId && item.marcadaNaoLida === true,
    (item) => ({ ...item, marcadaNaoLida: false }));
}

/**
 * Fixados antes dos demais, do mais recente para o mais antigo; o resto mantém a ordem do servidor. O servidor já
 * devolve assim — isto só mantém a ordem enquanto o otimista espera a revalidação.
 */
export function fixadosPrimeiro<T extends object>(itens: readonly T[]): T[] {
  const marcas = (item: T) => item as MarcasDoCartao;
  const fixados = itens.filter((item) => marcas(item).fixado === true)
    .sort((a, b) => (marcas(b).fixadoEm ?? "").localeCompare(marcas(a).fixadoEm ?? ""));
  if (fixados.length === 0) return [...itens];
  return [...fixados, ...itens.filter((item) => marcas(item).fixado !== true)];
}

/**
 * Atendimentos que o usuário silenciou. O ouvinte de notificações vive no layout (todas as páginas): não pode
 * depender de a lista de Atendimentos estar carregada para saber o que não deve tocar.
 */
export function useAtendimentosSilenciados(): ReadonlySet<string> {
  const usuarioId = useAuthStore((estado) => estado.usuarioId);
  const acessoClientes = useCapacidades().pode("clientes.acessar");
  const consulta = useQuery({
    queryKey: [...CHAVE_SILENCIADOS, usuarioId],
    queryFn: ({ signal }) => listarAtendimentosSilenciados(signal),
    enabled: acessoClientes && usuarioId != null,
    staleTime: 60_000,
  });
  return useMemo(() => new Set(acessoClientes ? consulta.data ?? [] : []), [acessoClientes, consulta.data]);
}
