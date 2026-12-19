import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";
import { COLUNAS_PADRAO, produto } from "@/test/fabricas-de-produtos";
import { renderizarProdutos, textosDeProdutos as t } from "@/test/render-produtos";

const api = vi.hoisted(() => ({
  listarProdutos: vi.fn(),
  contarProdutos: vi.fn(),
  listarColunas: vi.fn(),
  atualizarProduto: vi.fn(),
  criarProduto: vi.fn(),
  importacaoAtiva: vi.fn(),
  executarAcao: vi.fn(),
  consultarAcao: vi.fn(),
  pedirExportacao: vi.fn(),
  consultarExportacao: vi.fn(),
  consultarFoto: vi.fn(),
}));
vi.mock("@/lib/produtos/api", async (importOriginal) => ({ ...(await importOriginal<object>()), ...api }));
vi.mock("@/lib/auth/auth-store", () => ({ useAuthStore: (seletor: (s: unknown) => unknown) => seletor({ usuarioId: "u1" }) }));
// O jsdom não mede layout: o virtualizador devolve todas as linhas, como nos outros testes de lista.
vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: ({ count }: { count: number }) => ({
    getTotalSize: () => count * 52,
    getVirtualItems: () => Array.from({ length: count }, (_, index) => ({ index, start: 40 + index * 52 })),
    measureElement: vi.fn(),
    scrollToIndex: vi.fn(),
  }),
}));

import { PainelProdutos } from "./painel-produtos";

const CAMISETA = produto();
const BONE = produto({ id: "p2", nome: "Boné", codigo: "BON-01", ativo: false, versao: 1 });

function pagina(itens = [CAMISETA, BONE], proximoCursor: string | null = null) {
  return { itens, proximoCursor };
}

const abrir = (podeEditar = true) => renderizarProdutos(<PainelProdutos podeEditar={podeEditar} />);
const celula = (coluna: string, nome: string, texto: string) =>
  screen.getByRole("button", { name: `${coluna} de ${nome}: ${texto}. Editar` });

beforeEach(() => {
  Object.values(api).forEach((simulado) => simulado.mockReset());
  api.listarColunas.mockResolvedValue(COLUNAS_PADRAO);
  api.listarProdutos.mockResolvedValue(pagina());
  api.contarProdutos.mockResolvedValue({ total: 2, ativos: 1 });
  api.importacaoAtiva.mockResolvedValue(null);
  localStorage.clear();
});

describe("aba Produtos", () => {
  it("mostra esqueleto, depois a contagem e as linhas com inativas marcadas", async () => {
    abrir();
    expect(screen.getByRole("status", { name: t.carregando })).toBeInTheDocument();
    expect(await screen.findByText("2 produtos · 1 ativos")).toBeInTheDocument();
    const tabela = screen.getByRole("table", { name: t.tabela });
    expect(within(tabela).getAllByRole("row")).toHaveLength(3);
    expect(celula("Nome", "Boné", "Boné").closest("[role=row]")).toHaveAttribute("data-ativo", "false");
    expect(api.listarProdutos).toHaveBeenCalledWith({}, null, expect.anything());
  });

  it("erro ao carregar mostra o erro real e tenta de novo", async () => {
    api.listarProdutos.mockRejectedValueOnce(new ErroDeApi(500, null, "falhou"));
    abrir();
    expect(await screen.findByText(t.erroCarregar)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /tentar/i }));
    expect(await screen.findByRole("table", { name: t.tabela })).toBeInTheDocument();
  });

  it("catálogo vazio convida a cadastrar; Adicionar abre a linha nova já editando o nome", async () => {
    api.listarProdutos.mockResolvedValue(pagina([]));
    abrir();
    expect(await screen.findByText(t.vazioTitulo)).toBeInTheDocument();
    fireEvent.click(within(screen.getByText(t.vazioTitulo).parentElement!).getByRole("button", { name: t.adicionar }));
    const nome = await screen.findByRole("textbox", { name: /Nome/ });
    expect(nome).toHaveFocus();
    expect(nome.closest("[role=row]")).toHaveAttribute("data-novo", "true");
  });

  it("só leitura: sem ações e sem editores", async () => {
    abrir(false);
    await screen.findByRole("table", { name: t.tabela });
    expect(screen.queryByRole("button", { name: t.adicionar })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Editar$/ })).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Camiseta básica ativo" })).toHaveAttribute("data-disabled");
  });

  it("busca vai ao servidor depois da pausa e mostra quando nada bate", async () => {
    abrir();
    await screen.findByRole("table", { name: t.tabela });
    api.listarProdutos.mockResolvedValue(pagina([]));
    fireEvent.change(screen.getByRole("searchbox", { name: t.buscar }), { target: { value: "jaqueta" } });
    expect(await screen.findByText(t.semResultado)).toBeInTheDocument();
    expect(api.listarProdutos).toHaveBeenLastCalledWith({ q: "jaqueta" }, null, expect.anything());
  });

  it("edita a célula, Tab passa para a próxima e a linha grava com a versão", async () => {
    api.atualizarProduto.mockResolvedValue(produto({ nome: "Camiseta lisa", versao: 4 }));
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Nome de Camiseta básica: Camiseta básica. Editar" }));
    const campo = screen.getByRole("textbox", { name: /Nome/ });
    fireEvent.change(campo, { target: { value: "Camiseta lisa" } });
    fireEvent.keyDown(campo, { key: "Tab" });
    expect(screen.getByRole("textbox", { name: /Código/ })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("textbox", { name: /Código/ }), { key: "Escape" });
    await waitFor(() => expect(api.atualizarProduto).toHaveBeenCalledWith("p1", expect.objectContaining({ nome: "Camiseta lisa", versao: 3 })));
    expect(await screen.findByText(t.salvo)).toBeInTheDocument();
  });

  it("409 mostra quem ganhou e as duas saídas", async () => {
    const atual = produto({ nome: "Camiseta do colega", versao: 9 });
    api.atualizarProduto.mockRejectedValueOnce(new ErroDeApi(409, { codigo: "CATALOGO_CONFLITO_DE_VERSAO", atual } as never, "conflito"));
    abrir();
    fireEvent.click(await screen.findByRole("switch", { name: "Camiseta básica ativo" }));
    const aviso = await screen.findByText("Alguém alterou Camiseta básica.");
    const caixa = aviso.closest("[role=alert]") as HTMLElement;
    fireEvent.click(within(caixa).getByRole("button", { name: t.recarregar }));
    await waitFor(() => expect(screen.queryByText("Alguém alterou Camiseta básica.")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Nome de Camiseta do colega: Camiseta do colega. Editar" })).toBeInTheDocument();
  });

  it("o interruptor grava o ativo na hora", async () => {
    api.atualizarProduto.mockResolvedValue(produto({ ativo: false, versao: 4 }));
    abrir();
    fireEvent.click(await screen.findByRole("switch", { name: "Camiseta básica ativo" }));
    await waitFor(() => expect(api.atualizarProduto).toHaveBeenCalledWith("p1", expect.objectContaining({ ativo: false, versao: 3 })));
  });

  it("seleção mostra a barra de ações em massa", async () => {
    api.executarAcao.mockResolvedValue({ afetados: 1 });
    abrir();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Selecionar Boné" }));
    expect(screen.getByText(t.massa.selecionadoUm)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.massa.ativar }));
    await waitFor(() => expect(api.executarAcao).toHaveBeenCalledWith("ATIVAR", { ids: ["p2"] }));
    expect(await screen.findByText(t.massa.concluidaUm)).toBeInTheDocument();
  });

  it("exportar pede o arquivo com o filtro da tela e mostra o andamento", async () => {
    api.pedirExportacao.mockResolvedValue({ id: "e1", status: "PROCESSANDO", total: 2, processadas: 0 });
    api.consultarExportacao.mockResolvedValue({ id: "e1", status: "PROCESSANDO", total: 2, processadas: 1 });
    abrir();
    await screen.findByRole("table", { name: t.tabela });
    fireEvent.click(screen.getByRole("button", { name: t.maisAcoes }));
    fireEvent.click(await screen.findByRole("menuitem", { name: t.exportacao.xlsx }));
    await waitFor(() => expect(api.pedirExportacao).toHaveBeenCalledWith("XLSX", {}));
    expect(await screen.findByText("Preparando a exportação… 1 de 2")).toBeInTheDocument();
  });
});
