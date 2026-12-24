import { apiFetch, apiFetchArquivo } from "@/lib/api/http-client";

import type {
  AcaoEmMassa, AnaliseDaImportacao, ColunaDoProduto, ContagemDeProdutos, DadosDaColuna, DadosDoProduto,
  EnvioDeFoto, Exportacao, FiltroDeProdutos, FormatoDeExportacao, FotoDoProduto, ImportacaoEnviada, Mapeamento,
  ModoDeImportacao, PaginaDeProdutos, PreviaDaImportacao, Produto, ProgressoDaAcao, ProgressoDaImportacao,
  ResultadoDaAcao,
} from "./types";

export const ROTA_PRODUTOS = "/api/v1/automacao/produtos";
export const TAMANHO_DA_PAGINA = 50;

const json = (corpo: unknown) => JSON.stringify(corpo);

/** Parâmetros da lista; filtro vazio não vira parâmetro. */
export function parametrosDaLista(filtro: FiltroDeProdutos, cursor: string | null): URLSearchParams {
  const parametros = new URLSearchParams({ limite: String(TAMANHO_DA_PAGINA), ordem: "nome" });
  if (cursor) parametros.set("cursor", cursor);
  const q = filtro.q?.trim();
  if (q) parametros.set("q", q);
  if (filtro.ativo !== undefined) parametros.set("ativo", String(filtro.ativo));
  if (filtro.foto) parametros.set("foto", filtro.foto);
  for (const [chave, valor] of Object.entries(filtro.f ?? {})) parametros.set(`f.${chave}`, valor);
  return parametros;
}

/** Filtro no corpo de ações em massa e exportação: o mesmo da lista, sem chaves vazias. */
export function filtroDoCorpo(filtro: FiltroDeProdutos): FiltroDeProdutos {
  return {
    ...(filtro.q?.trim() && { q: filtro.q.trim() }),
    ...(filtro.ativo !== undefined && { ativo: filtro.ativo }),
    ...(filtro.foto && { foto: filtro.foto }),
    ...(filtro.f && Object.keys(filtro.f).length > 0 && { f: filtro.f }),
  };
}

export const listarProdutos = (filtro: FiltroDeProdutos, cursor: string | null, signal?: AbortSignal) =>
  apiFetch<PaginaDeProdutos>(`${ROTA_PRODUTOS}?${parametrosDaLista(filtro, cursor)}`, { signal });

export const contarProdutos = () => apiFetch<ContagemDeProdutos>(`${ROTA_PRODUTOS}/contagem`);

export const criarProduto = (dados: DadosDoProduto) =>
  apiFetch<Produto>(ROTA_PRODUTOS, { method: "POST", body: json(dados) });

export const atualizarProduto = (id: string, dados: DadosDoProduto & { versao: number }) =>
  apiFetch<Produto>(`${ROTA_PRODUTOS}/${id}`, { method: "PUT", body: json(dados) });

export const executarAcao = (acao: AcaoEmMassa, alvo: { ids: string[] } | { filtro: FiltroDeProdutos }) =>
  apiFetch<ResultadoDaAcao>(`${ROTA_PRODUTOS}/acoes`, { method: "POST", body: json({ acao, ...alvo }) });

export const consultarAcao = (id: string) => apiFetch<ProgressoDaAcao>(`${ROTA_PRODUTOS}/acoes/${id}`);

// Colunas
export const listarColunas = () => apiFetch<ColunaDoProduto[]>(`${ROTA_PRODUTOS}/colunas`);

export const criarColuna = (dados: DadosDaColuna) =>
  apiFetch<ColunaDoProduto>(`${ROTA_PRODUTOS}/colunas`, { method: "POST", body: json(dados) });

export const atualizarColuna = (id: string, dados: DadosDaColuna & { versao: number }) =>
  apiFetch<ColunaDoProduto>(`${ROTA_PRODUTOS}/colunas/${id}`, { method: "PUT", body: json(dados) });

export const ordenarColunas = (ids: string[]) =>
  apiFetch<void>(`${ROTA_PRODUTOS}/colunas/ordem`, { method: "PUT", body: json({ ids }) });

export const desativarColuna = (id: string) =>
  apiFetch<ColunaDoProduto>(`${ROTA_PRODUTOS}/colunas/${id}/desativar`, { method: "POST" });

export const reativarColuna = (id: string) =>
  apiFetch<ColunaDoProduto>(`${ROTA_PRODUTOS}/colunas/${id}/reativar`, { method: "POST" });

// Foto
export const pedirEnvioDeFoto = (produtoId: string, arquivo: { tipo: string; bytes: number }) =>
  apiFetch<EnvioDeFoto>(`${ROTA_PRODUTOS}/${produtoId}/foto/envio`, { method: "POST", body: json(arquivo) });

export const confirmarFoto = (produtoId: string, imagemId: string) =>
  apiFetch<void>(`${ROTA_PRODUTOS}/${produtoId}/foto/${imagemId}/confirmar`, { method: "POST" });

export const consultarFoto = (produtoId: string) => apiFetch<FotoDoProduto | null>(`${ROTA_PRODUTOS}/${produtoId}/foto`);

export const removerFoto = (produtoId: string) =>
  apiFetch<void>(`${ROTA_PRODUTOS}/${produtoId}/foto`, { method: "DELETE" });

// Exportação
export const pedirExportacao = (formato: FormatoDeExportacao, filtro: FiltroDeProdutos) =>
  apiFetch<Exportacao>(`${ROTA_PRODUTOS}/exportacoes`, { method: "POST", body: json({ formato, filtro: filtroDoCorpo(filtro) }) });

export const consultarExportacao = (id: string) => apiFetch<Exportacao>(`${ROTA_PRODUTOS}/exportacoes/${id}`);

// Importação
export function enviarPlanilha(arquivo: File) {
  const corpo = new FormData();
  corpo.append("arquivo", arquivo);
  return apiFetch<ImportacaoEnviada>(`${ROTA_PRODUTOS}/importacoes`, { method: "POST", body: corpo });
}

export const enviarGoogleSheets = (url: string) =>
  apiFetch<ImportacaoEnviada>(`${ROTA_PRODUTOS}/importacoes/google-sheets`, { method: "POST", body: json({ url }) });

export const analisarImportacao = (id: string, aba?: string) =>
  apiFetch<AnaliseDaImportacao>(`${ROTA_PRODUTOS}/importacoes/${id}/analise`, { method: "POST", body: json(aba ? { aba } : {}) });

export const preverImportacao = (id: string, mapeamento: Mapeamento[], modo: ModoDeImportacao) =>
  apiFetch<PreviaDaImportacao>(`${ROTA_PRODUTOS}/importacoes/${id}/previa`, { method: "POST", body: json({ mapeamento, modo }) });

export const processarImportacao = (id: string) =>
  apiFetch<ProgressoDaImportacao>(`${ROTA_PRODUTOS}/importacoes/${id}/processar`, { method: "POST" });

export const consultarImportacao = (id: string) =>
  apiFetch<ProgressoDaImportacao>(`${ROTA_PRODUTOS}/importacoes/${id}`);

/** 204 (nenhuma em andamento) chega como `undefined`; vira `null` para o cache. */
export const importacaoAtiva = async () =>
  (await apiFetch<ProgressoDaImportacao | undefined>(`${ROTA_PRODUTOS}/importacoes/ativa`)) ?? null;

export const cancelarImportacao = (id: string) =>
  apiFetch<void>(`${ROTA_PRODUTOS}/importacoes/${id}/cancelar`, { method: "POST" });

export const baixarRecusadas = (id: string) => apiFetchArquivo(`${ROTA_PRODUTOS}/importacoes/${id}/recusadas.csv`);
