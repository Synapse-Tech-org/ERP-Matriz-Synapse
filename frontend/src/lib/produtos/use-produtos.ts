"use client";

import {
  useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient,
} from "@tanstack/react-query";

import { ErroDeApi } from "@/lib/api/errors";
import { codigoDoCatalogo } from "./problemas";

import {
  atualizarColuna, consultarAcao, consultarExportacao, consultarFoto, consultarImportacao,
  contarProdutos, criarColuna, desativarColuna, executarAcao, importacaoAtiva, listarColunas, listarProdutos,
  ordenarColunas, reativarColuna,
} from "./api";
import type {
  AcaoEmMassa, ColunaDoProduto, DadosDaColuna, FiltroDeProdutos, PaginaDeProdutos, Produto, StatusDaImportacao,
  StatusDeTarefa,
} from "./types";

/** Intervalo das consultas de acompanhamento (foto, importação, exportação, ação em massa). */
export const INTERVALO_DE_ACOMPANHAMENTO_MS = 1500;
/** O aviso de importação ativa no topo só precisa saber se ainda há uma rodando. */
const INTERVALO_DA_IMPORTACAO_ATIVA_MS = 5000;

export const chavesDeProdutos = {
  raiz: ["automacao", "produtos"] as const,
  lista: (filtro: FiltroDeProdutos) => ["automacao", "produtos", "lista", filtro] as const,
  listas: ["automacao", "produtos", "lista"] as const,
  contagem: ["automacao", "produtos", "contagem"] as const,
  colunas: ["automacao", "produtos", "colunas"] as const,
  foto: (id: string) => ["automacao", "produtos", "foto", id] as const,
  importacaoAtiva: ["automacao", "produtos", "importacao", "ativa"] as const,
  importacao: (id: string) => ["automacao", "produtos", "importacao", id] as const,
  exportacao: (id: string) => ["automacao", "produtos", "exportacao", id] as const,
  acao: (id: string) => ["automacao", "produtos", "acao", id] as const,
};

const TERMINAIS_DE_TAREFA: readonly StatusDeTarefa[] = ["CONCLUIDA", "FALHOU"];
export const TERMINAIS_DA_IMPORTACAO: readonly StatusDaImportacao[] = ["CONCLUIDA", "FALHOU", "CANCELADA"];

export function useProdutos(filtro: FiltroDeProdutos) {
  return useInfiniteQuery({
    queryKey: chavesDeProdutos.lista(filtro),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => listarProdutos(filtro, pageParam, signal),
    getNextPageParam: (pagina: PaginaDeProdutos) => pagina.proximoCursor ?? undefined,
  });
}

export function useContagemDeProdutos(habilitada = true) {
  return useQuery({ queryKey: chavesDeProdutos.contagem, queryFn: contarProdutos, enabled: habilitada });
}

export function useColunasDeProdutos() {
  return useQuery({ queryKey: chavesDeProdutos.colunas, queryFn: listarColunas });
}

/** Troca o produto em todas as listas em cache, sem refazer a consulta (a versão nova vem do servidor). */
export function substituirProdutoNasListas(cache: QueryClient, produto: Produto) {
  cache.setQueriesData<InfiniteData<PaginaDeProdutos>>({ queryKey: chavesDeProdutos.listas }, (dados) => dados && {
    ...dados,
    pages: dados.pages.map((pagina) => ({
      ...pagina,
      itens: pagina.itens.map((item) => (item.id === produto.id ? produto : item)),
    })),
  });
}

/** Depois de criar, a posição certa depende da ordenação do servidor: as listas são refeitas. */
export function atualizarDepoisDeEscrever(cache: QueryClient) {
  void cache.invalidateQueries({ queryKey: chavesDeProdutos.listas });
  void cache.invalidateQueries({ queryKey: chavesDeProdutos.contagem });
}


export function useAcaoEmMassa() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ acao, alvo }: { acao: AcaoEmMassa; alvo: { ids: string[] } | { filtro: FiltroDeProdutos } }) => executarAcao(acao, alvo),
    onSuccess: (resultado) => {
      if ("afetados" in resultado) atualizarDepoisDeEscrever(cache);
    },
  });
}

export function useProgressoDaAcao(id: string | null) {
  const cache = useQueryClient();
  return useQuery({
    queryKey: chavesDeProdutos.acao(id ?? ""),
    enabled: id !== null,
    queryFn: async () => {
      const progresso = await consultarAcao(id!);
      if (TERMINAIS_DE_TAREFA.includes(progresso.status)) atualizarDepoisDeEscrever(cache);
      return progresso;
    },
    refetchInterval: (consulta) => (consulta.state.data && TERMINAIS_DE_TAREFA.includes(consulta.state.data.status)
      ? false : INTERVALO_DE_ACOMPANHAMENTO_MS),
  });
}

function useMutacaoDeColuna<V>(executar: (variaveis: V) => Promise<unknown>) {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: executar,
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: chavesDeProdutos.colunas });
      void cache.invalidateQueries({ queryKey: chavesDeProdutos.listas });
    },
  });
}

export const useCriarColuna = () => useMutacaoDeColuna((dados: DadosDaColuna) => criarColuna(dados));
export const useAtualizarColuna = () =>
  useMutacaoDeColuna(({ coluna, dados }: { coluna: ColunaDoProduto; dados: DadosDaColuna }) =>
    atualizarColuna(coluna.id, { ...dados, versao: coluna.versao }));
export const useOrdenarColunas = () => useMutacaoDeColuna((ids: string[]) => ordenarColunas(ids));
export const useAtivacaoDeColuna = () =>
  useMutacaoDeColuna(({ id, ativa }: { id: string; ativa: boolean }) => (ativa ? reativarColuna(id) : desativarColuna(id)));

/** Foto do produto; consulta de novo enquanto o servidor ainda processa. Sem foto (404) = `null`. */
export function useFotoDoProduto(produtoId: string | null) {
  return useQuery({
    queryKey: chavesDeProdutos.foto(produtoId ?? ""),
    enabled: produtoId !== null,
    queryFn: async () => {
      try {
        return (await consultarFoto(produtoId!)) ?? null;
      } catch (erro) {
        if (erro instanceof ErroDeApi && erro.status === 404 && codigoDoCatalogo(erro) !== "CATALOGO_DESLIGADO") return null;
        throw erro;
      }
    },
    refetchInterval: (consulta) => {
      const status = consulta.state.data?.status;
      return status === "AGUARDANDO" || status === "PROCESSANDO" ? INTERVALO_DE_ACOMPANHAMENTO_MS : false;
    },
  });
}

export function useImportacaoAtiva() {
  return useQuery({
    queryKey: chavesDeProdutos.importacaoAtiva,
    queryFn: importacaoAtiva,
    refetchInterval: INTERVALO_DA_IMPORTACAO_ATIVA_MS,
  });
}

export function useProgressoDaImportacao(id: string | null) {
  const cache = useQueryClient();
  return useQuery({
    queryKey: chavesDeProdutos.importacao(id ?? ""),
    enabled: id !== null,
    queryFn: async () => {
      const progresso = await consultarImportacao(id!);
      if (TERMINAIS_DA_IMPORTACAO.includes(progresso.status)) {
        atualizarDepoisDeEscrever(cache);
        void cache.invalidateQueries({ queryKey: chavesDeProdutos.importacaoAtiva });
      }
      return progresso;
    },
    refetchInterval: (consulta) => {
      const status = consulta.state.data?.status;
      return status === undefined || status === "PROCESSANDO" ? INTERVALO_DE_ACOMPANHAMENTO_MS : false;
    },
  });
}

export function useProgressoDaExportacao(id: string | null) {
  return useQuery({
    queryKey: chavesDeProdutos.exportacao(id ?? ""),
    enabled: id !== null,
    queryFn: () => consultarExportacao(id!),
    refetchInterval: (consulta) => (consulta.state.data && TERMINAIS_DE_TAREFA.includes(consulta.state.data.status)
      ? false : INTERVALO_DE_ACOMPANHAMENTO_MS),
  });
}
