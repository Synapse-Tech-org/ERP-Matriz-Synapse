import { act, render, screen } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useAuthStore } from "@/lib/auth/auth-store";
import { QueryProvider } from "@/lib/query/query-provider";

import { obterMinhasPermissoes } from "./api";
import type { MinhasPermissoes, Papel } from "./types";
import { useMinhasPermissoes } from "./use-gestao";

vi.mock("./api", () => ({ obterMinhasPermissoes: vi.fn() }));

function sessao(sub: string, papel: Papel) {
  return { accessToken: `teste.${btoa(JSON.stringify({ sub, papel }))}.sintetico`, expiraEmSegundos: 300 };
}

function permissao(papel: Papel, revisao: number, clientes: boolean): MinhasPermissoes {
  return { usuarioId: "operador-sintetico", papel, revisao, acessaGestao: false, editaPerfis: false,
    editaExcecoes: false, capacidades: {
      "clientes.acessar": { permitido: clientes, alcance: null, motivo: clientes ? "PERMITIDO" : "DESLIGADO" },
      "chat_interno.usar": { permitido: true, alcance: null, motivo: "PERMITIDO" },
    } };
}

afterEach(() => {
  useAuthStore.getState().limparSessao();
  vi.mocked(obterMinhasPermissoes).mockReset();
});

describe("revalidação de permissões da sessão", () => {
  it("não exibe permissão antiga após o refresh trocar o papel e criar outro cache", async () => {
    const id = "operador-sintetico";
    const ler = vi.mocked(obterMinhasPermissoes);
    ler.mockResolvedValue(permissao("ATENDENTE", 10, true));
    useAuthStore.getState().definirSessao(sessao(id, "ATENDENTE"));
    function Efetivas() {
      const cache = useQueryClient();
      cache.setDefaultOptions({ queries: { retry: false } });
      const query = useMinhasPermissoes();
      return <><button onClick={() => void query.refetch()}>Atualizar</button>
        {query.data?.capacidades["clientes.acessar"].permitido && <p>Cliente autorizado</p>}
        {query.data?.capacidades["chat_interno.usar"].permitido && <p>Chat autorizado</p>}
        {query.isError && <p>Revisão pendente</p>}
      </>;
    }
    render(<QueryProvider><Efetivas /></QueryProvider>);
    expect(await screen.findByText("Cliente autorizado")).toBeInTheDocument();

    ler.mockResolvedValue(permissao("ATENDENTE", 10, true));
    act(() => {
      useAuthStore.getState().observarRevisaoDeAcesso(12);
      useAuthStore.getState().observarRevisaoDeAcesso(11);
      useAuthStore.getState().definirSessao(sessao(id, "OPERADOR"));
    });
    expect(await screen.findByText("Revisão pendente")).toBeInTheDocument();
    expect(screen.queryByText("Cliente autorizado")).not.toBeInTheDocument();
    expect(useAuthStore.getState().revisaoMinimaDeAcesso).toBe(12);

    ler.mockResolvedValue(permissao("OPERADOR", 12, false));
    act(() => screen.getByRole("button", { name: "Atualizar" }).click());
    expect(await screen.findByText("Chat autorizado")).toBeInTheDocument();
    expect(screen.queryByText("Cliente autorizado")).not.toBeInTheDocument();
  });

  it("trocar de conta não herda o piso de outra sessão", () => {
    useAuthStore.getState().definirSessao(sessao("antiga", "ATENDENTE"));
    useAuthStore.getState().observarRevisaoDeAcesso(40);
    useAuthStore.getState().definirSessao(sessao("nova", "OPERADOR"));
    expect(useAuthStore.getState().revisaoMinimaDeAcesso).toBeNull();
  });
});
