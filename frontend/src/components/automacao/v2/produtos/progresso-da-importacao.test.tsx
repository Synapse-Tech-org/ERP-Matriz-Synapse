import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { renderizarProdutos, textosDeProdutos } from "@/test/render-produtos";

const api = vi.hoisted(() => ({ consultarImportacao: vi.fn(), cancelarImportacao: vi.fn(), baixarRecusadas: vi.fn() }));
vi.mock("@/lib/produtos/api", async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }));

import { ProgressoDaImportacao } from "./progresso-da-importacao";

const t = textosDeProdutos.importacao;
const base = { id: "i1", total: 200, processadas: 50, criadas: 40, atualizadas: 8, recusadas: 2, erros: [{ linha: 7, motivo: "Preço inválido" }] };

beforeEach(() => Object.values(api).forEach((simulado) => simulado.mockReset()));

describe("progresso da importação", () => {
  it("barra, contadores anunciados e cancelar", async () => {
    api.consultarImportacao.mockResolvedValue({ ...base, status: "PROCESSANDO" });
    api.cancelarImportacao.mockResolvedValue(undefined);
    renderizarProdutos(<ProgressoDaImportacao id="i1" />);
    const barra = await screen.findByRole("progressbar", { name: t.progresso });
    expect(barra).toHaveAttribute("aria-valuenow", "25");
    expect(barra).toHaveAttribute("aria-valuetext", "50 de 200 linhas");
    const contadores = screen.getByText(t.criadas).closest("dl")!;
    expect(contadores).toHaveAttribute("aria-live", "polite");
    expect(contadores).toHaveTextContent("40");
    expect(screen.getByText("Linha 7: Preço inválido")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.cancelar }));
    await waitFor(() => expect(api.cancelarImportacao).toHaveBeenCalledWith("i1"));
    expect(await screen.findByRole("button", { name: t.cancelando })).toBeDisabled();
  });

  it("concluída com recusas oferece o CSV das linhas recusadas", async () => {
    api.consultarImportacao.mockResolvedValue({ ...base, status: "CONCLUIDA", processadas: 200 });
    api.baixarRecusadas.mockResolvedValue({ blob: new Blob(["a"]), nome: "recusadas.csv" });
    URL.createObjectURL = vi.fn(() => "blob:x");
    URL.revokeObjectURL = vi.fn();
    renderizarProdutos(<ProgressoDaImportacao id="i1" />);
    expect(await screen.findByText(t.status.CONCLUIDA)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.cancelar })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.baixarRecusadas }));
    await waitFor(() => expect(api.baixarRecusadas).toHaveBeenCalledWith("i1"));
  });

  it("erro na consulta mostra o erro real", async () => {
    api.consultarImportacao.mockRejectedValue(new Error("rede"));
    renderizarProdutos(<ProgressoDaImportacao id="i1" />);
    expect(await screen.findByText(t.erro)).toBeInTheDocument();
  });
});
