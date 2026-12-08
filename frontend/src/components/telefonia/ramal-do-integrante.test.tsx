import type { ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";
import { TextosProvider } from "@/lib/config/textos-provider";
import type { RamalDaCentral } from "@/lib/telefonia/ramais-da-central";
import { textosReais } from "@/test/textos-reais";

import { CelulaDoRamal, mensagemDeErroDoRamal, RamalDoIntegrante } from "./ramal-do-integrante";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/http-client", () => ({ apiFetch: api }));

const t = textosReais.telefonia.ramalNaEquipe;

/** Contrato falso de `GET /api/v1/telefonia/ramais-da-central`. */
const RAMAIS: RamalDaCentral[] = [
  { extensionUuid: "ext-201", ramal: "201", nome: "Recepção", habilitado: true, suspenso: false, vinculadoA: null },
  { extensionUuid: "ext-202", ramal: "202", nome: "Comercial", habilitado: true, suspenso: false, vinculadoA: "usuario-b" },
  { extensionUuid: "ext-203", ramal: "203", nome: "Antigo", habilitado: false, suspenso: false, vinculadoA: null },
  { extensionUuid: "ext-204", ramal: "204", nome: "Suspenso", habilitado: true, suspenso: true, vinculadoA: null },
];
const PESSOAS = new Map([["usuario-a", "Ana Sintética"], ["usuario-b", "Bruno Sintético"]]);

function montar(filho: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <TextosProvider textos={textosReais}>{filho}</TextosProvider>
    </QueryClientProvider>,
  );
}

function ramalDaAna(ramais = RAMAIS, podeAtribuir = true) {
  return montar(<RamalDoIntegrante usuarioId="usuario-a" nome="Ana Sintética" ramais={ramais} pessoas={PESSOAS} podeAtribuir={podeAtribuir} />);
}

async function escolher(rotulo: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "Ramal de Ana Sintética" }));
  const opcao = await screen.findByRole("option", { name: rotulo });
  fireEvent.pointerMove(opcao);
  fireEvent.pointerUp(opcao);
  fireEvent.keyDown(opcao, { key: "Enter" });
}

beforeEach(() => {
  api.mockReset();
  api.mockResolvedValue({});
});

describe("ramal do integrante", () => {
  it("marca ramal em uso e indisponível na central e não deixa escolher", async () => {
    ramalDaAna();
    fireEvent.click(screen.getByRole("combobox", { name: "Ramal de Ana Sintética" }));
    expect(await screen.findByRole("option", { name: "201 · Recepção" })).not.toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("option", { name: "202 · com Bruno Sintético" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("option", { name: "203 · indisponível na central" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("option", { name: "204 · indisponível na central" })).toHaveAttribute("aria-disabled", "true");
  });

  it("escolher um ramal livre faz o PUT do vínculo", async () => {
    ramalDaAna();
    await escolher("201 · Recepção");
    await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/telefonia/usuarios/usuario-a/ramal", {
      method: "PUT",
      body: JSON.stringify({ extensionUuid: "ext-201" }),
    }));
  });

  it("com ramal, oferece remover e faz o DELETE", async () => {
    ramalDaAna(RAMAIS.map((r) => (r.extensionUuid === "ext-201" ? { ...r, vinculadoA: "usuario-a" } : r)));
    fireEvent.click(screen.getByRole("button", { name: "Remover o ramal de Ana Sintética" }));
    await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/telefonia/usuarios/usuario-a/ramal", { method: "DELETE" }));
  });

  it("sem ramal não mostra o botão de remover", () => {
    ramalDaAna();
    expect(screen.queryByRole("button", { name: /Remover o ramal/ })).toBeNull();
  });

  it("recusa do backend vira mensagem do catálogo", async () => {
    api.mockRejectedValue(new ErroDeApi(409, { status: 409, motivo: "RAMAL_JA_VINCULADO" }, "x"));
    ramalDaAna();
    await escolher("201 · Recepção");
    expect(await screen.findByRole("alert")).toHaveTextContent(t.jaVinculado);
  });

  it("sem poder atribuir, só mostra o ramal atual", () => {
    ramalDaAna(RAMAIS.map((r) => (r.extensionUuid === "ext-201" ? { ...r, vinculadoA: "usuario-a" } : r)), false);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("201")).toBeInTheDocument();
  });
});

describe("célula do ramal", () => {
  const consulta = (parcial: Partial<UseQueryResult<RamalDaCentral[]>>) => parcial as UseQueryResult<RamalDaCentral[]>;

  it("falha na lista da central vira alerta", () => {
    montar(<CelulaDoRamal consulta={consulta({ isError: true })} usuarioId="usuario-a" nome="Ana" pessoas={PESSOAS} podeAtribuir />);
    expect(screen.getByRole("alert")).toHaveTextContent(t.erroLista);
  });

  it("enquanto carrega, avisa", () => {
    montar(<CelulaDoRamal consulta={consulta({ isError: false, data: undefined })} usuarioId="usuario-a" nome="Ana" pessoas={PESSOAS} podeAtribuir />);
    expect(screen.getByText(t.carregando)).toBeInTheDocument();
  });
});

describe("mensagem de erro do ramal", () => {
  it.each([
    ["RAMAL_JA_VINCULADO", t.jaVinculado],
    ["TELEFONIA_NAO_CONFIGURADA", t.naoConfigurada],
    ["CENTRAL_INDISPONIVEL", t.centralIndisponivel],
    ["OUTRO", t.erroSalvar],
  ])("%s", (motivo, esperada) => {
    expect(mensagemDeErroDoRamal(t, new ErroDeApi(409, { motivo }, "x"))).toBe(esperada);
  });

  it("sem erro, nada; erro que não é da API, genérico", () => {
    expect(mensagemDeErroDoRamal(t, null)).toBeNull();
    expect(mensagemDeErroDoRamal(t, new Error("rede"))).toBe(t.erroSalvar);
  });
});
