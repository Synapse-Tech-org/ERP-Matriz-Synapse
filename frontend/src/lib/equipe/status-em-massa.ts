"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api/http-client";

import type { StatusPresenca } from "./types";

/** E254: ferramenta de homologação; o botão só existe onde a instância ligou a chave. */
export const FLAG_STATUS_EM_MASSA = "gestao.status_em_massa";

const ROTA = "/api/v1/usuarios/presenca/todos";

export interface ResumoDaPresencaDeTodos {
  total: number;
  online: number;
  ausente: number;
  offline: number;
  presencaAutomatica: boolean;
}

export interface ResultadoDaPresencaDeTodos {
  alterados: number;
  jaEstavam: number;
  ajustesLimpos: number;
}

/** Lido a cada abertura do diálogo: a contagem mostrada antes de aplicar não pode vir de cache. */
export function useResumoDaPresencaDeTodos() {
  return useQuery({
    queryKey: ["equipe", "presenca-de-todos"],
    queryFn: () => apiFetch<ResumoDaPresencaDeTodos>(ROTA),
    staleTime: 0,
    gcTime: 0,
  });
}

export function useAlterarPresencaDeTodos() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (status: StatusPresenca) =>
      apiFetch<ResultadoDaPresencaDeTodos>(ROTA, { method: "POST", body: JSON.stringify({ status }) }),
    // Também no erro: se a resposta se perdeu, a lista mostra o que de fato ficou gravado.
    onSettled: () => Promise.all([
      cache.invalidateQueries({ queryKey: ["equipe"] }),
      cache.invalidateQueries({ queryKey: ["me"] }),
    ]),
  });
}
