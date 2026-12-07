import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { EtapaAtendimento } from "@/lib/lead/types";

import { DescricoesDasEtapas } from "./descricoes-das-etapas";

const authMock = vi.hoisted(() => ({ papel: "GESTOR" as string | null }));
const api = vi.hoisted(() => ({ listarEtapas: vi.fn(), atualizarEtapa: vi.fn() }));

const TEXTOS = {
  automacao: {
    carregando: "Carregando...", salvar: "Salvar", salvando: "Salvando...", erroSalvar: "Erro ao salvar.",
    classificacaoFunil: {
      titulo: "Classificação do funil", ajuda: "Ajuda", tempo: "Tempo de inatividade", unidade: "minutos",
      etapasTitulo: "Quando usar cada etapa", etapasAjuda: "A Automação lê estas descrições.",
      quandoUsar: "Quando usar esta etapa", contador: "{atual}/{maximo}",
      somenteGestor: "Só gestores e administradores editam as descrições das etapas.",
      semEtapas: "Nenhuma etapa cadastrada no funil.", erroEtapas: "Não foi possível carregar as etapas.",
    },
  },
};

vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => TEXTOS }));
vi.mock("@/lib/auth/auth-store", () => ({ useAuthStore: (seletor: (estado: { papel: string | null }) => unknown) => seletor(authMock) }));
vi.mock("@/lib/lead/api", () => api);

const ETAPAS: EtapaAtendimento[] = [
  { id: "e1", nome: "Novo contato", ordem: 1, corVisual: "#2563eb", descricao: null },
  { id: "e2", nome: "Proposta", ordem: 2, corVisual: null, descricao: "Cliente pediu orçamento." },
];

function renderizar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={cliente}><DescricoesDasEtapas /></QueryClientProvider>);
}

describe("DescricoesDasEtapas", () => {
  beforeEach(() => {
    authMock.papel = "GESTOR";
    api.listarEtapas.mockReset().mockResolvedValue(ETAPAS);
    api.atualizarEtapa.mockReset().mockResolvedValue(ETAPAS[0]);
  });

  it("mostra um campo por etapa com a descrição atual e o contador", async () => {
    renderizar();

    const vazio = await screen.findByLabelText("Quando usar esta etapa — Novo contato");
    const preenchido = screen.getByLabelText("Quando usar esta etapa — Proposta");
    expect(vazio).toHaveValue("");
    expect(preenchido).toHaveValue("Cliente pediu orçamento.");
    expect(screen.getByText("0/1000")).toBeInTheDocument();
    expect(screen.getByText("24/1000")).toBeInTheDocument();
  });

  it("limita o campo a 1000 caracteres e atualiza o contador", async () => {
    renderizar();
    const campo = await screen.findByLabelText("Quando usar esta etapa — Novo contato");

    expect(campo).toHaveAttribute("maxLength", "1000");
    fireEvent.change(campo, { target: { value: "a".repeat(1000) } });
    expect(screen.getByText("1000/1000")).toBeInTheDocument();
  });

  it("salva pelo PUT da etapa reenviando nome, ordem e cor sem mudança", async () => {
    renderizar();
    const campo = await screen.findByLabelText("Quando usar esta etapa — Novo contato");
    const [salvarNovoContato] = screen.getAllByRole("button", { name: "Salvar" });
    expect(salvarNovoContato).toBeDisabled();

    fireEvent.change(campo, { target: { value: "Primeira mensagem do cliente." } });
    fireEvent.click(salvarNovoContato);

    await waitFor(() => expect(api.atualizarEtapa).toHaveBeenCalledWith("e1", {
      nome: "Novo contato", ordem: 1, corVisual: "#2563eb", descricao: "Primeira mensagem do cliente.",
    }));
  });

  it("apagar o texto envia vazio para o backend limpar a descrição", async () => {
    renderizar();
    const campo = await screen.findByLabelText("Quando usar esta etapa — Proposta");

    fireEvent.change(campo, { target: { value: "" } });
    fireEvent.click(screen.getAllByRole("button", { name: "Salvar" })[1]);

    await waitFor(() => expect(api.atualizarEtapa).toHaveBeenCalledWith("e2", expect.objectContaining({ descricao: "" })));
  });

  it("subgestor vê as descrições, mas não edita", async () => {
    authMock.papel = "SUBGESTOR";
    renderizar();

    expect(await screen.findByLabelText("Quando usar esta etapa — Proposta")).toBeDisabled();
    expect(screen.getByText(TEXTOS.automacao.classificacaoFunil.somenteGestor)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Salvar" })).not.toBeInTheDocument();
  });

  it("funil sem etapas mostra estado vazio de verdade", async () => {
    api.listarEtapas.mockResolvedValue([]);
    renderizar();

    expect(await screen.findByText("Nenhuma etapa cadastrada no funil.")).toBeInTheDocument();
  });
});
