"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useFuncionalidadesHabilitadas } from "@/lib/config/use-funcionalidades";

import { chaveDoPeriodo, isoLocal, type Periodo } from "./periodo";
import { carregarFonteDeTelefonia, type FonteDeTelefonia } from "./porta";
import type { AlvoDaLigacao, ConfiguracaoDeGravacao } from "./tipos";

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
  conexao: ["telefonia", "conexao"] as const,
  softphone: ["telefonia", "softphone"] as const,
  gravacao: ["telefonia", "gravacao"] as const,
  equipe: ["telefonia", "equipe"] as const,
  recentes: ["telefonia", "recentes"] as const,
  // O dia entra na chave: com a página aberta depois da meia-noite, "hoje" vira outro dia e o
  // cache do dia anterior não pode ser reaproveitado.
  painel: (periodo: Periodo, hoje: Date) => ["telefonia", "painel", chaveDoPeriodo(periodo), isoLocal(hoje)] as const,
  chamadas: (periodo: Periodo, hoje: Date) => ["telefonia", "chamadas", chaveDoPeriodo(periodo), isoLocal(hoje)] as const,
  ramais: (periodo: Periodo, hoje: Date) => ["telefonia", "ramais", chaveDoPeriodo(periodo), isoLocal(hoje)] as const,
};

/**
 * Data local de hoje, que vira à meia-noite. Um único temporizador até o próximo dia — não é
 * consulta periódica: nenhuma requisição sai daqui, só muda a chave das consultas.
 */
export function useHoje(): Date {
  const [hoje, setHoje] = useState(() => new Date());
  useEffect(() => {
    const amanha = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() + 1);
    const id = setTimeout(() => setHoje(new Date()), Math.max(1_000, amanha.getTime() - Date.now() + 1_000));
    return () => clearTimeout(id);
  }, [hoje]);
  return hoje;
}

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

/** Selo de conexão do cabeçalho: vem da porta, nunca de texto fixo. Pronto para push, sem polling. */
export function useConexaoDaTelefonia(fonte: FonteDeTelefonia | undefined) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.conexao,
    queryFn: () => (fonte as FonteDeTelefonia).obterConexao(),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

export function usePainelDaTelefonia(fonte: FonteDeTelefonia | undefined, periodo: Periodo, hoje: Date) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.painel(periodo, hoje),
    queryFn: () => (fonte as FonteDeTelefonia).obterPainel(periodo, hoje),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

export function useChamadasDaTelefonia(fonte: FonteDeTelefonia | undefined, periodo: Periodo, hoje: Date) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.chamadas(periodo, hoje),
    queryFn: () => (fonte as FonteDeTelefonia).listarChamadas(periodo, hoje),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

export function useRamaisDaTelefonia(fonte: FonteDeTelefonia | undefined, periodo: Periodo, hoje: Date) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.ramais(periodo, hoje),
    queryFn: () => (fonte as FonteDeTelefonia).obterRamais(periodo, hoje),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

/** Ramal e modo de gravação do usuário, que a janela de ligação aplica. */
export function useSoftphone(fonte: FonteDeTelefonia | undefined) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.softphone,
    queryFn: () => (fonte as FonteDeTelefonia).obterSoftphone(),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

/** Regras de gravação da Gestão (Configurações gerais › "Ligações e gravação"). */
export function useConfiguracaoDeGravacao(fonte: FonteDeTelefonia | undefined) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.gravacao,
    queryFn: () => (fonte as FonteDeTelefonia).obterConfiguracaoDeGravacao(),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

/** Aplica as regras; o softphone busca de novo e a janela passa a usar o modo novo na próxima ligação. */
export function useSalvarConfiguracaoDeGravacao(fonte: FonteDeTelefonia | undefined) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: (configuracao: ConfiguracaoDeGravacao) => {
      if (!fonte) return Promise.reject(new Error("Fonte da Telefonia indisponível"));
      return fonte.salvarConfiguracaoDeGravacao(configuracao);
    },
    onSuccess: (salva) => {
      cache.setQueryData(CHAVES_TELEFONIA.gravacao, salva.configuracao);
      void cache.invalidateQueries({ queryKey: CHAVES_TELEFONIA.softphone });
    },
  });
}

/** Colegas da aba Equipe e da lista de transferência. */
export function useEquipeDaTelefonia(fonte: FonteDeTelefonia | undefined) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.equipe,
    queryFn: () => (fonte as FonteDeTelefonia).listarEquipe(),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

/** Recentes da janela; recarregados quando uma ligação da janela termina. */
export function useRecentesDaTelefonia(fonte: FonteDeTelefonia | undefined) {
  return useQuery({
    queryKey: CHAVES_TELEFONIA.recentes,
    queryFn: () => (fonte as FonteDeTelefonia).listarRecentes(),
    enabled: Boolean(fonte),
    ...SEM_REVALIDACAO,
  });
}

/**
 * Interface de abertura da janela de ligação (E236 §4, item 4). A janela, montada no shell pelo
 * `ProvedorDeLigacao`, publica a função por este contexto; sem alvo abre vazia. Com a flag desligada o valor é `null` e os botões "Ligar"
 * ficam desabilitados — nunca um botão que não faz nada.
 */
export type AbrirLigacao = (alvo?: AlvoDaLigacao) => void;

export const AberturaDeLigacaoContext = createContext<AbrirLigacao | null>(null);

export function useAberturaDeLigacao(): AbrirLigacao | null {
  return useContext(AberturaDeLigacaoContext);
}
