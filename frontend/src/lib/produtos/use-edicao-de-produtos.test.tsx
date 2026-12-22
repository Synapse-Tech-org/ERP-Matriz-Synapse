import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";
import { COLUNAS_PADRAO, produto } from "@/test/fabricas-de-produtos";

const api = vi.hoisted(() => ({ atualizarProduto: vi.fn(), criarProduto: vi.fn() }));
vi.mock("./api", () => api);

import { ESPERA_PARA_GRAVAR_MS, useEdicaoDeProdutos } from "./use-edicao-de-produtos";

function montar() {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const envolver = ({ children }: { children: ReactNode }) => <QueryClientProvider client={cache}>{children}</QueryClientProvider>;
  return renderHook(() => useEdicaoDeProdutos(COLUNAS_PADRAO), { wrapper: envolver });
}

beforeEach(() => {
  api.atualizarProduto.mockReset();
  api.criarProduto.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("useEdicaoDeProdutos", () => {
  it("grava a linha com a versão depois da espera ao sair da célula", async () => {
    vi.useFakeTimers();
    const original = produto();
    api.atualizarProduto.mockResolvedValue(produto({ nome: "Camiseta lisa", versao: 4 }));
    const { result } = montar();
    act(() => result.current.alterar("p1", original, "nome", "Camiseta lisa"));
    act(() => result.current.aoSairDaCelula("p1"));
    expect(api.atualizarProduto).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(ESPERA_PARA_GRAVAR_MS); });
    expect(api.atualizarProduto).toHaveBeenCalledWith("p1", expect.objectContaining({ nome: "Camiseta lisa", versao: 3 }));
    expect(result.current.edicoes.p1.estado).toBe("salvo");
  });

  it("não grava valor que a tela já sabe que é inválido", async () => {
    const { result } = montar();
    act(() => result.current.alterar("p1", produto(), "cor", "Verde"));
    await act(async () => { await result.current.gravar("p1"); });
    expect(api.atualizarProduto).not.toHaveBeenCalled();
    expect(result.current.edicoes.p1).toMatchObject({ estado: "erro", erros: { cor: "OPCAO_INVALIDA" } });
  });

  it("409 vira conflito; Manter o meu grava por cima da versão atual", async () => {
    const atual = produto({ nome: "Camiseta do colega", versao: 7 });
    api.atualizarProduto
      .mockRejectedValueOnce(new ErroDeApi(409, { codigo: "CATALOGO_CONFLITO_DE_VERSAO", atual } as never, "conflito"))
      .mockResolvedValueOnce(produto({ nome: "Minha camiseta", versao: 8 }));
    const { result } = montar();
    act(() => result.current.alterar("p1", produto(), "nome", "Minha camiseta"));
    await act(async () => { await result.current.gravar("p1"); });
    expect(result.current.edicoes.p1).toMatchObject({ estado: "conflito", atual });

    await act(async () => { result.current.manterOMeu("p1"); });
    await waitFor(() => expect(result.current.edicoes.p1.estado).toBe("salvo"));
    expect(api.atualizarProduto).toHaveBeenLastCalledWith("p1", expect.objectContaining({ nome: "Minha camiseta", versao: 7 }));
  });

  it("Recarregar fica com a versão do servidor", async () => {
    const atual = produto({ nome: "Camiseta do colega", versao: 7 });
    api.atualizarProduto.mockRejectedValueOnce(new ErroDeApi(409, { atual } as never, "conflito"));
    const { result } = montar();
    act(() => result.current.alterar("p1", produto(), "nome", "Minha camiseta"));
    await act(async () => { await result.current.gravar("p1"); });
    act(() => result.current.recarregar("p1"));
    expect(result.current.dadosDaLinha("p1", atual).nome).toBe("Camiseta do colega");
    expect(api.atualizarProduto).toHaveBeenCalledTimes(1);
  });

  it("422 aponta o campo recusado com o motivo do servidor", async () => {
    api.atualizarProduto.mockRejectedValueOnce(new ErroDeApi(422, {
      codigo: "CATALOGO_VALORES_INVALIDOS", detail: "Há valores inválidos.", erros: [{ campo: "preco", motivo: "NUMERO_INVALIDO" }],
    } as never, "inválido"));
    const { result } = montar();
    act(() => result.current.alterar("p1", produto(), "preco", 10));
    await act(async () => { await result.current.gravar("p1"); });
    expect(result.current.edicoes.p1).toMatchObject({ estado: "erro", erros: { preco: "NUMERO_INVALIDO" }, mensagem: "Há valores inválidos." });
  });

  it("produto novo entra no topo e é criado por POST", async () => {
    api.criarProduto.mockResolvedValue(produto({ id: "p9", nome: "Boné" }));
    const { result } = montar();
    let id = "";
    act(() => { id = result.current.adicionar(); });
    expect(result.current.novos).toEqual([id]);
    act(() => result.current.alterar(id, null, "nome", "Boné"));
    await act(async () => { await result.current.gravar(id); });
    expect(api.criarProduto).toHaveBeenCalledWith(expect.objectContaining({ nome: "Boné" }));
    expect(result.current.criadosAqui.has("p9")).toBe(true);
  });
});
