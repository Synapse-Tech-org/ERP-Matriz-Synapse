"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  alterarSituacaoDoCampo,
  criarCampo,
  editarCampo,
  listarCamposParaGestao,
  reordenarCampos,
  type DefinicaoDeCampo,
} from "./campos-da-ficha";

/** A ficha lê `["campos-customizados"]`; a gestão vive abaixo, para uma invalidação renovar as duas. */
const CHAVE = ["campos-customizados"] as const;

export function useCamposParaGestao() {
  return useQuery({ queryKey: [...CHAVE, "gestao"], queryFn: listarCamposParaGestao });
}

function useMutacaoDeCampos<T>(executar: (dados: T) => Promise<unknown>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: executar,
    // Também na recusa: ordem desatualizada e campo removido pedem a lista de novo.
    onSettled: () => cache.invalidateQueries({ queryKey: CHAVE }),
  });
}

export function useSalvarCampoDaFicha() {
  return useMutacaoDeCampos(({ chave, definicao }: { chave: string | null; definicao: DefinicaoDeCampo }) =>
    chave === null ? criarCampo(definicao) : editarCampo(chave, definicao),
  );
}

export function useReordenarCampos() {
  return useMutacaoDeCampos(reordenarCampos);
}

export function useAlterarSituacaoDoCampo() {
  return useMutacaoDeCampos(({ chave, ativo }: { chave: string; ativo: boolean }) =>
    alterarSituacaoDoCampo(chave, ativo),
  );
}
