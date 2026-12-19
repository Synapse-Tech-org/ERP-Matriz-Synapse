import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";
import { COLUNAS_PADRAO } from "@/test/fabricas-de-produtos";
import { renderizarProdutos, textosDeProdutos } from "@/test/render-produtos";

const api = vi.hoisted(() => ({
  enviarPlanilha: vi.fn(), enviarGoogleSheets: vi.fn(), analisarImportacao: vi.fn(), preverImportacao: vi.fn(),
  processarImportacao: vi.fn(), consultarImportacao: vi.fn(), cancelarImportacao: vi.fn(), criarColuna: vi.fn(),
}));
vi.mock("@/lib/produtos/api", async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }));

import { AssistenteDeImportacao } from "./assistente-de-importacao";

const t = textosDeProdutos.importacao;
const comum = textosDeProdutos;
const ANALISE = {
  cabecalho: ["Produto", "SKU", "Valor"],
  amostra: [["Camiseta", "C1", "39,90"], ["Boné", "B1", "x"]],
  sugestao: [{ indice: 0, coluna: "nome" }, { indice: 1, coluna: "codigo" }, { indice: 2, coluna: null }],
};
const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";

const abrir = () => renderizarProdutos(<AssistenteDeImportacao colunas={COLUNAS_PADRAO} onFechar={vi.fn()} />);
const etapaAtual = () => screen.getByRole("list", { name: t.passos }).querySelector("[aria-current=step]");

beforeEach(() => Object.values(api).forEach((simulado) => simulado.mockReset()));

describe("assistente de importação", () => {
  it("valida o link do Google Sheets enquanto digita", () => {
    abrir();
    const link = screen.getByRole("textbox", { name: t.link });
    fireEvent.change(link, { target: { value: "https://exemplo.com/planilha" } });
    expect(screen.getByText(t.linkInvalido)).toBeInTheDocument();
    expect(link).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: comum.continuar })).toBeDisabled();
    fireEvent.change(link, { target: { value: `https://docs.google.com/spreadsheets/d/${ID}/edit` } });
    expect(screen.getByText(t.linkValido)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: comum.continuar })).toBeEnabled();
  });

  it("recusa do envio mostra o motivo do servidor", async () => {
    api.enviarGoogleSheets.mockRejectedValue(new ErroDeApi(422, { detail: "A planilha não está compartilhada." }, "x"));
    abrir();
    fireEvent.change(screen.getByRole("textbox", { name: t.link }), { target: { value: `https://docs.google.com/spreadsheets/d/${ID}` } });
    fireEvent.click(screen.getByRole("button", { name: comum.continuar }));
    expect(await screen.findByText("A planilha não está compartilhada.")).toBeInTheDocument();
  });

  it("arquivo → mapeamento sugerido → prévia com erros → importar e acompanhar", async () => {
    api.enviarPlanilha.mockResolvedValue({ id: "i1", status: "ENVIADA", fonte: "XLSX", abas: null });
    api.analisarImportacao.mockResolvedValue(ANALISE);
    api.preverImportacao.mockResolvedValue({
      linhas: [
        { linha: 2, celulas: ["Camiseta", "C1", "39,90"], erros: [] },
        { linha: 3, celulas: ["Boné", "B1", "x"], erros: [{ indice: 1, motivo: "Código repetido" }] },
      ],
    });
    api.processarImportacao.mockResolvedValue({ id: "i1", status: "PROCESSANDO" });
    api.consultarImportacao.mockResolvedValue({ id: "i1", status: "PROCESSANDO", total: 2, processadas: 1, criadas: 1, atualizadas: 0, recusadas: 0 });
    abrir();
    expect(etapaAtual()).toHaveTextContent(t.enviar);

    const arquivo = new File(["x"], "catalogo.xlsx");
    fireEvent.change(screen.getByLabelText(t.escolher, { selector: "input" }), { target: { files: [arquivo] } });
    expect(screen.getByText("Arquivo: catalogo.xlsx")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: comum.continuar }));

    const mapa = await screen.findByRole("table", { name: t.mapear });
    expect(etapaAtual()).toHaveTextContent(t.mapear);
    expect(api.enviarPlanilha).toHaveBeenCalledWith(arquivo);
    expect(within(mapa).getByText("Exemplos: Camiseta · Boné")).toBeInTheDocument();
    expect(within(mapa).getAllByText(t.sugerida)).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: t.verPrevia }));
    await waitFor(() => expect(api.preverImportacao).toHaveBeenCalledWith("i1", [
      { indice: 0, coluna: "nome" }, { indice: 1, coluna: "codigo" }, { indice: 2, coluna: null },
    ], "ADICIONAR"));
    expect(await screen.findByText("1 linha da prévia tem erro e será recusada.")).toBeInTheDocument();
    expect(screen.getByText("Erro: Código repetido")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: t.iniciar }));
    expect(await screen.findByRole("progressbar", { name: t.progresso })).toHaveAttribute("aria-valuenow", "50");
    expect(etapaAtual()).toHaveTextContent(t.processar);
  });

  it("sem coluna para o nome, a prévia fica bloqueada", async () => {
    api.enviarPlanilha.mockResolvedValue({ id: "i1", status: "ENVIADA", fonte: "CSV" });
    api.analisarImportacao.mockResolvedValue({ ...ANALISE, sugestao: [] });
    abrir();
    fireEvent.change(screen.getByLabelText(t.escolher, { selector: "input" }), { target: { files: [new File(["x"], "a.csv")] } });
    fireEvent.click(screen.getByRole("button", { name: comum.continuar }));
    expect(await screen.findByText(t.faltaNome)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.verPrevia })).toBeDisabled();
  });

  it("com id de importação ativa, abre direto no acompanhamento", async () => {
    api.consultarImportacao.mockResolvedValue({ id: "i9", status: "PROCESSANDO", total: null, processadas: 3, criadas: 3, atualizadas: 0, recusadas: 0 });
    renderizarProdutos(<AssistenteDeImportacao colunas={COLUNAS_PADRAO} importacaoId="i9" onFechar={vi.fn()} />);
    expect(await screen.findByRole("progressbar", { name: t.progresso })).toHaveAttribute("aria-valuetext", "3 linhas");
  });
});
