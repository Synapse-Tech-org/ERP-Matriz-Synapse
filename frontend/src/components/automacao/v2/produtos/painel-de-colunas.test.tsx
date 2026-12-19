import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { COLUNAS_PADRAO, coluna } from "@/test/fabricas-de-produtos";
import { renderizarProdutos, textosDeProdutos } from "@/test/render-produtos";

const api = vi.hoisted(() => ({ ordenarColunas: vi.fn(), criarColuna: vi.fn(), atualizarColuna: vi.fn(), desativarColuna: vi.fn(), reativarColuna: vi.fn() }));
vi.mock("@/lib/produtos/api", async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }));

import { PainelDeColunas } from "./painel-de-colunas";

const c = textosDeProdutos.colunasPainel;
const COLUNAS = [...COLUNAS_PADRAO, coluna("antiga", { rotulo: "Antiga", ativa: false, ordem: 9 })];
const abrir = () => renderizarProdutos(<PainelDeColunas aberto colunas={COLUNAS} onFechar={vi.fn()} />);

beforeEach(() => {
  Object.values(api).forEach((simulado) => simulado.mockReset().mockResolvedValue(undefined));
});

describe("painel de colunas", () => {
  it("fixas com cadeado e sem mover; marcações e tipo de cada coluna", () => {
    abrir();
    const ativas = screen.getByRole("region", { name: c.ativas });
    expect(within(ativas).getAllByLabelText(c.fixa)).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Subir Nome" })).not.toBeInTheDocument();
    expect(within(ativas).getByText(textosDeProdutos.tipos.MOEDA)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: c.inativas })).toHaveTextContent("Antiga");
  });

  it("subir e descer mandam a ordem completa, fixas primeiro", async () => {
    abrir();
    expect(screen.getByRole("button", { name: "Subir Preço" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Subir Cor" }));
    await waitFor(() => expect(api.ordenarColunas).toHaveBeenCalledWith(["c-nome", "c-codigo", "c-cor", "c-preco"]));
  });

  it("arrastar e soltar reordena", async () => {
    abrir();
    const item = (rotulo: string) => screen.getByText(rotulo, { selector: "strong" }).closest("[draggable]") as HTMLElement;
    fireEvent.dragStart(item("Preço"), { dataTransfer: { effectAllowed: "" } });
    fireEvent.dragOver(item("Cor"));
    fireEvent.drop(item("Cor"));
    await waitFor(() => expect(api.ordenarColunas).toHaveBeenCalledWith(["c-nome", "c-codigo", "c-cor", "c-preco"]));
  });

  it("criar coluna de lista exige opções", async () => {
    api.criarColuna.mockResolvedValue(coluna("tamanho"));
    abrir();
    fireEvent.click(screen.getByRole("button", { name: c.nova }));
    fireEvent.change(screen.getByRole("textbox", { name: c.rotulo }), { target: { value: "Tamanho" } });
    const criar = screen.getAllByRole("button", { name: c.criar }).at(-1)!;
    expect(criar).toBeEnabled();
    fireEvent.click(criar);
    await waitFor(() => expect(api.criarColuna).toHaveBeenCalledWith(expect.objectContaining({ rotulo: "Tamanho", tipo: "TEXTO", visivelParaIa: true })));
  });

  it("reativar coluna desativada", async () => {
    abrir();
    fireEvent.click(within(screen.getByRole("region", { name: c.inativas })).getByRole("button", { name: c.reativar }));
    await waitFor(() => expect(api.reativarColuna).toHaveBeenCalledWith("c-antiga"));
  });

  it("na coluna fixa só o que pode mudar fica liberado", () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: "Editar Nome" }));
    expect(screen.getByRole("switch", { name: new RegExp(c.obrigatoria) })).toHaveAttribute("data-disabled");
    expect(screen.getByRole("switch", { name: new RegExp(c.usadaPelaIa) })).not.toHaveAttribute("data-disabled");
  });
});
