import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GestaoTextosSchema } from "@/lib/config/schema-gestao";
import type { Papel } from "@/lib/gestao/types";

import { StatusEmMassa } from "./status-em-massa";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/http-client", () => ({ apiFetch: api }));

const textos = GestaoTextosSchema.parse(undefined);
const t = textos.statusEmMassa;
const ROTA = "/api/v1/usuarios/presenca/todos";
const resumo = { total: 12, online: 3, ausente: 1, offline: 8, presencaAutomatica: false };

interface Cenario {
  flags?: string[];
  dados?: typeof resumo;
  falhaAoAplicar?: boolean;
}

function montar(papel: Papel, { flags = ["gestao.status_em_massa"], dados = resumo, falhaAoAplicar = false }: Cenario = {}) {
  api.mockImplementation(async (rota: string, opcoes?: { method?: string }) => {
    if (rota === "/api/v1/config/features") return flags;
    if (rota === ROTA && opcoes?.method === "POST") {
      if (falhaAoAplicar) throw new Error("falhou");
      return { alterados: 9, jaEstavam: 3, ajustesLimpos: 2 };
    }
    return dados;
  });
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidar = vi.spyOn(cache, "invalidateQueries");
  render(<QueryClientProvider client={cache}><StatusEmMassa textos={textos} papel={papel} /></QueryClientProvider>);
  return { invalidar };
}

async function abrir() {
  fireEvent.click(await screen.findByRole("button", { name: new RegExp(t.botao) }));
  await screen.findByText(/Vale para 12 usuários ativos/);
}

describe("alterar o status de todos (E254)", () => {
  beforeEach(() => api.mockReset());

  it.each<Papel>(["GESTOR", "SUBGESTOR", "ATENDENTE", "OPERADOR"])("não renderiza para %s nem consulta a chave", (papel) => {
    montar(papel);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });

  it("não renderiza com a chave desligada", async () => {
    montar("ADMINISTRADOR", { flags: [] });
    await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/config/features"));
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("mostra a contagem, só aplica com uma opção escolhida e avisa o resultado", async () => {
    const { invalidar } = montar("ADMINISTRADOR");
    await abrir();

    const aplicar = screen.getByRole("button", { name: t.aplicar });
    expect(aplicar).toBeDisabled();
    expect(screen.queryByText(t.avisoAutomatica)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: t.opcoes.ONLINE.rotulo }));
    expect(aplicar).toBeEnabled();
    fireEvent.click(aplicar);

    expect(await screen.findByText("12 usuários agora estão Online")).toBeInTheDocument();
    expect(api).toHaveBeenCalledWith(ROTA, { method: "POST", body: JSON.stringify({ status: "ONLINE" }) });
    expect(invalidar).toHaveBeenCalledWith({ queryKey: ["equipe"] });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.fecharAviso }));
    expect(screen.queryByText("12 usuários agora estão Online")).not.toBeInTheDocument();
  });

  it("avisa quando a presença automática está ligada", async () => {
    montar("ADMINISTRADOR", { dados: { ...resumo, presencaAutomatica: true } });
    await abrir();
    expect(screen.getByText(t.avisoAutomatica)).toBeInTheDocument();
  });

  it("mantém o diálogo aberto e mostra o erro se a aplicação falhar", async () => {
    montar("ADMINISTRADOR", { falhaAoAplicar: true });
    await abrir();
    fireEvent.click(screen.getByRole("radio", { name: t.opcoes.OFFLINE.rotulo }));
    fireEvent.click(screen.getByRole("button", { name: t.aplicar }));

    expect(await screen.findByRole("alert")).toHaveTextContent(t.erro);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
