"use client";

import { createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";

import { useFuncionalidadesHabilitadas } from "@/lib/config/use-funcionalidades";

import { chaveDoPeriodo, type Periodo } from "./periodo";
import { carregarFonteDeTelefonia, type FonteDeTelefonia } from "./porta";
import type { AlvoDaLigacao } from "./tipos";

/** Flag por instância (tabela `feature_flag`). Ausente = desligada: nada da Telefonia aparece. */
export const FLAG_TELEFONIA = "telefonia";

export type EstadoDaTelefonia = "carregando" | "erro" | "ligada" | "desligada";

export function useEstadoDaTelefonia(): EstadoDaTelefonia {
  const funcionalidades = useFuncionalidadesHabilitadas();
  if (funcionalidades.isPending) return "carregando";
  if (funcionalidades.isError) return "erro";
  return funcionalidades.data.includes(FLAG_TELEFONIA) ? "ligada" : "desligada";
}

/**
 * Chaves do cache. O "Ao vivo" fica pronto para push: quem assinar o tópico STOMP da central
 * chama `queryClient.setQueryData(CHAVES_TELEFONIA.agora, novoEstado)` — nenhuma consulta periódica.
 */
export const CHAVES_TELEFONIA = {
  fonte: ["telefonia", "fonte"] as const,
  agora: ["telefonia", "agora"] as const,
  painel: (periodo: Periodo) => ["telefonia", "painel", chaveDoPeriodo(periodo)] as const,
  chamadas: (periodo: Periodo) => ["telefonia", "chamadas", chaveDoPeriodo(periodo)] as const,
  ramais: (periodo: Periodo) => ["telefonia", "ramais", chaveDoPeriodo(periodo)] as const,
};

/** A fonte (hoje, a de demonstração) só é baixada com a flag ligada. */
export function useFonteDeTelefonia() {
  const ligada = useEstadoDaTelefonia() === "ligada";
  return useQuery({
    queryKey: CHAVES_TELEFONIA.fonte,
    queryFn: carregarFonteDeTelefonia,
    enabled: ligada,
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

const SEM_REVALIDACAO = { staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

export function useAgoraDaTelefonia(fonte: FonteDeTelefonia | undefined) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.agora,
    queryFn: () => (fonte as FonteDeTelefonia).obterAgora(),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

export function usePainelDaTelefonia(fonte: FonteDeTelefonia | undefined, periodo: Periodo, hoje: Date) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.painel(periodo),
    queryFn: () => (fonte as FonteDeTelefonia).obterPainel(periodo, hoje),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

export function useChamadasDaTelefonia(fonte: FonteDeTelefonia | undefined, periodo: Periodo, hoje: Date) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.chamadas(periodo),
    queryFn: () => (fonte as FonteDeTelefonia).listarChamadas(periodo, hoje),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

export function useRamaisDaTelefonia(fonte: FonteDeTelefonia | undefined, periodo: Periodo, hoje: Date) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.ramais(periodo),
    queryFn: () => (fonte as FonteDeTelefonia).obterRamais(periodo, hoje),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

/**
 * Interface de abertura da janela de ligação (E236 §4, item 4). A janela chega no PR 2, montada no
 * shell, e publica a função por este contexto. Sem provedor o valor é `null` e os botões "Ligar"
 * ficam desabilitados — nunca um botão que não faz nada.
 */
export const AberturaDeLigacaoContext = createContext<((alvo: AlvoDaLigacao) => void) | null>(null);

export function useAberturaDeLigacao(): ((alvo: AlvoDaLigacao) => void) | null {
  return useContext(AberturaDeLigacaoContext);
}
