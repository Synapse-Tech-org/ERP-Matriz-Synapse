"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api/http-client";

/** Ramal do domínio na FS PBX, com quem já o usa no CRM (`GET /api/v1/telefonia/ramais-da-central`). */
export interface RamalDaCentral {
  extensionUuid: string;
  ramal: string;
  nome: string;
  habilitado: boolean;
  suspenso: boolean;
  vinculadoA: string | null;
}

export interface VinculoDeRamal {
  usuarioId: string;
  extensionUuid: string;
  ramal: string;
}

const CHAVE_RAMAIS_DA_CENTRAL = ["telefonia", "ramais-da-central"] as const;
const BASE = "/api/v1/telefonia";

/** Ramal que a central marca como desabilitado ou suspenso: aparece, mas não pode ser escolhido. */
export function ramalIndisponivel(ramal: RamalDaCentral): boolean {
  return !ramal.habilitado || ramal.suspenso;
}

/** Só com a flag `telefonia` e `equipe.editar`: sem isso a rota nem é chamada. */
export function useRamaisDaCentral(habilitado: boolean) {
  return useQuery({
    queryKey: CHAVE_RAMAIS_DA_CENTRAL,
    queryFn: async () => (await apiFetch<{ ramais: RamalDaCentral[] }>(`${BASE}/ramais-da-central`)).ramais,
    enabled: habilitado,
    retry: false,
  });
}

export function useVincularRamal() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ usuarioId, extensionUuid }: { usuarioId: string; extensionUuid: string }) =>
      apiFetch<VinculoDeRamal>(`${BASE}/usuarios/${usuarioId}/ramal`, {
        method: "PUT",
        body: JSON.stringify({ extensionUuid }),
      }),
    onSettled: () => cache.invalidateQueries({ queryKey: CHAVE_RAMAIS_DA_CENTRAL }),
  });
}

export function useDesvincularRamal() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (usuarioId: string) => apiFetch<void>(`${BASE}/usuarios/${usuarioId}/ramal`, { method: "DELETE" }),
    onSettled: () => cache.invalidateQueries({ queryKey: CHAVE_RAMAIS_DA_CENTRAL }),
  });
}
