"use client";

import { useQuery } from "@tanstack/react-query";

import { useCapacidades } from "@/lib/gestao/use-capacidades";

import { carregarControleDeChamada } from "./porta";
import type { MotivoDaIndisponibilidade } from "./sip/credencial";

/** Capacidade que libera o softphone real (E239). Sem ela, a janela continua em demonstração. */
export const CAPACIDADE_DE_LIGAR = "telefonia.ligar";

/** O modo entra na chave: perder a permissão nunca reaproveita o controle real do cache. */
export function chaveDoControle(real: boolean) {
  return ["telefonia", "controle", real ? "real" : "demonstracao"] as const;
}

/** Flag `telefonia` já conferida por quem monta a janela; aqui só a capacidade calculada pelo backend. */
export function useSoftphoneReal(): boolean {
  return useCapacidades().pode(CAPACIDADE_DE_LIGAR);
}

/**
 * 404 `SEM_RAMAL` / 503 `TELEFONIA_NAO_CONFIGURADA`. Lido pelo nome do erro para que o shell não
 * precise carregar o módulo da credencial só para um `instanceof`.
 */
export function motivoDaIndisponibilidade(erro: unknown): MotivoDaIndisponibilidade | null {
  if (!(erro instanceof Error) || erro.name !== "SoftphoneIndisponivel") return null;
  const motivo = (erro as Error & { motivo?: unknown }).motivo;
  return motivo === "sem_ramal" || motivo === "nao_configurada" ? motivo : null;
}

const TENTATIVAS_EM_FALHA_DE_REDE = 2;

/**
 * Controle da janela, um por aba (a consulta é compartilhada entre o provedor do shell e a janela).
 * Sem nova tentativa automática quando o motivo é de configuração: pedir de novo não muda a resposta
 * e gastaria o limite de 10 credenciais por minuto.
 */
export function useControleDeChamada(real: boolean, habilitado = true) {
  return useQuery({
    queryKey: chaveDoControle(real),
    queryFn: () => carregarControleDeChamada({ real }),
    enabled: habilitado,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: (falhas, erro) => motivoDaIndisponibilidade(erro) === null && falhas < TENTATIVAS_EM_FALHA_DE_REDE,
  });
}
