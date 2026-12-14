import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GestaoTextosSchema } from "@/lib/config/schema-gestao";
import { SetoresTextosSchema } from "@/lib/config/schema-setores";
import type { VisaoDeSetores } from "@/lib/gestao/setores";
import type { MinhasPermissoes } from "@/lib/gestao/types";

const TEXTOS_GESTAO = GestaoTextosSchema.parse(undefined);
const TEXTOS_SETORES = SetoresTextosSchema.parse(undefined);

vi.mock("@/lib/config/textos-provider", () => ({
  useTextos: () => ({ gestao: TEXTOS_GESTAO, setores: TEXTOS_SETORES, equipe: {} }),
}));

let funcionalidades: string[] = [];
vi.mock("@/lib/config/use-funcionalidades", () => ({ useFuncionalidadesHabilitadas: () => ({ data: funcionalidades }) }));

const consultaDeSetores = vi.fn();
const criar = { mutate: vi.fn(), isPending: false, isError: false, error: null as unknown };
const atualizar = { mutate: vi.fn(), isPending: false, isError: false, error: null as unknown };
const atribuir = { mutate: vi.fn(), isPending: false, isError: false, error: null as unknown };
const criarUsuario = { mutate: vi.fn(), isPending: false, isError: false, error: null as unknown };
let visao: VisaoDeSetores;
vi.mock("@/lib/gestao/setores", async (original) => ({
  ...(await original<typeof import("@/lib/gestao/setores")>()),
  useSetores: (habilitado: boolean) => {
    consultaDeSetores(habilitado);
    return { data: habilitado ? visao : undefined };
  },
  useCriarSetor: () => criar,
  useAtualizarSetor: () => atualizar,
  useAtribuirSetor: () => atribuir,
}));

vi.mock("@/lib/gestao/use-gestao", () => ({
  CHAVE_GESTAO: ["gestao"],
  usePerfis: () => ({ isLoading: false, isError: false, data: [], refetch: vi.fn() }),
  usePermissoesDaEquipe: () => ({ isLoading: false, isError: false, data: [], refetch: vi.fn() }),
}));

vi.mock("@/lib/equipe/use-equipe", () => ({
  useEquipe: () => ({
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    data: [
      { id: "ana", nome: "Ana Atendente", email: "ana@x", papel: "ATENDENTE", ativo: true, fotoUrl: null, statusPresenca: "ONLINE", disponivelParaIa: true },
    ],
  }),
  useAvaliacoesEquipe: () => ({ data: undefined }),
  useDesempenhoEquipe: () => ({ data: undefined }),
  useCriarUsuario: () => criarUsuario,
  useEditarUsuario: () => ({ mutate: vi.fn(), isPending: false, error: null }),
  useDesativarUsuario: () => ({ mutate: vi.fn(), isPending: false, isError: false }),
  useGerarSenhaProvisoria: () => ({ mutate: vi.fn(), isError: false }),
  useAtualizarDisponibilidadeParaIa: () => ({ mutate: vi.fn(), isPending: false }),
}));

import { AbaEquipe } from "./aba-equipe";

function minhasDe(papel: MinhasPermissoes["papel"], capacidades: string[]): MinhasPermissoes {
  return {
    usuarioId: "eu",
    papel,
    revisao: 1,
    acessaGestao: true,
    editaPerfis: false,
    editaExcecoes: false,
    capacidades: Object.fromEntries(capacidades.map((id) => [id, { permitido: true, motivo: "PERMITIDO" as const, alcance: null }])),
  };
}

const fecharNovo = vi.fn();
function renderizar(minhas: MinhasPermissoes, novoAberto = false) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <AbaEquipe layoutV2={novoAberto} textos={TEXTOS_GESTAO} minhas={minhas} novoAberto={novoAberto} onFecharNovo={fecharNovo} onAbrirPerfil={vi.fn()} />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  funcionalidades = [];
  visao = {
    setores: [
      { id: "s1", nome: "Vendas", recebeDaTriagem: true, ativo: true, quantidadeDeUsuarios: 1 },
      { id: "s2", nome: "Diretoria", recebeDaTriagem: false, ativo: true, quantidadeDeUsuarios: 0 },
    ],
    atribuicoes: [{ usuarioId: "ana", setorId: "s1" }],
  };
});

describe("Setores na aba Equipe", () => {
  it("com a capacidade desligada não há painel, coluna nem consulta de setores", () => {
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));

    expect(screen.queryByRole("region", { name: TEXTOS_SETORES.titulo })).not.toBeInTheDocument();
    expect(screen.queryByText(TEXTOS_SETORES.colunaSetor)).not.toBeInTheDocument();
    expect(consultaDeSetores).toHaveBeenCalledWith(false);
    expect(consultaDeSetores).not.toHaveBeenCalledWith(true);
  });

  it("ligada, gestor vê os setores, a coluna e cria um setor novo", () => {
    funcionalidades = ["setores"];
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));

    const painel = screen.getByRole("region", { name: TEXTOS_SETORES.titulo });
    expect(within(painel).getByText("Vendas")).toBeInTheDocument();
    expect(within(painel).getByText("Diretoria")).toBeInTheDocument();
    expect(screen.getByText(TEXTOS_SETORES.colunaSetor)).toBeInTheDocument();

    fireEvent.change(within(painel).getByLabelText(TEXTOS_SETORES.nome), { target: { value: "  Posvenda " } });
    fireEvent.click(within(painel).getByRole("button", { name: TEXTOS_SETORES.criar }));

    expect(criar.mutate).toHaveBeenCalledWith("Posvenda", expect.anything());
  });

  it("ligada, gestor liga/desliga 'recebe da triagem' preservando nome e situação", () => {
    funcionalidades = ["setores"];
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));

    fireEvent.click(screen.getByRole("switch", { name: "Recebe da triagem: Diretoria" }));

    expect(atualizar.mutate).toHaveBeenCalledWith(
      { id: "s2", dados: { nome: "Diretoria", recebeDaTriagem: true, ativo: true } },
      expect.anything(),
    );
  });

  it("ligada, o setor do integrante aparece e a escolha chama a atribuição", () => {
    funcionalidades = ["setores"];
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));

    expect(screen.getByRole("combobox", { name: "Setor de Ana Atendente" })).toHaveTextContent("Vendas");
  });

  it("sem equipe.editar o painel é só leitura e não oferece criar nem atribuir", () => {
    funcionalidades = ["setores"];
    renderizar(minhasDe("SUBGESTOR", ["equipe.ver"]));

    const painel = screen.getByRole("region", { name: TEXTOS_SETORES.titulo });
    expect(within(painel).getByText("Vendas")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: TEXTOS_SETORES.criar })).not.toBeInTheDocument();
    expect(screen.getByText(TEXTOS_SETORES.somenteGestao)).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Setor de Ana Atendente" })).not.toBeInTheDocument();
    expect(within(painel).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(painel).getByText(TEXTOS_SETORES.naoRecebeDaTriagem)).toBeInTheDocument();
  });

  it("o painel vem depois da lista de integrantes e conta os setores", () => {
    funcionalidades = ["setores"];
    visao.setores[1].ativo = false;
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));

    const painel = screen.getByRole("region", { name: TEXTOS_SETORES.titulo });
    expect(screen.getByRole("table").compareDocumentPosition(painel)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(painel).getByText("2 setores · 1 inativo")).toBeInTheDocument();
    expect(within(painel).getByText("1 integrante")).toBeInTheDocument();
  });

  it("renomeia com Enter, e Esc desiste devolvendo o foco ao botão", () => {
    funcionalidades = ["setores"];
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));
    const abrir = () => fireEvent.click(screen.getByRole("button", { name: "Renomear Vendas" }));

    abrir();
    const campo = screen.getByRole("textbox", { name: "Renomear Vendas" });
    expect(campo).toHaveFocus();
    fireEvent.change(campo, { target: { value: "Outro" } });
    fireEvent.keyDown(campo, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Renomear Vendas" })).toHaveFocus();
    expect(atualizar.mutate).not.toHaveBeenCalled();

    abrir();
    const reaberto = screen.getByRole("textbox", { name: "Renomear Vendas" });
    expect(reaberto).toHaveValue("Vendas");
    fireEvent.change(reaberto, { target: { value: " Comercial " } });
    fireEvent.submit(reaberto.closest("form")!);
    expect(atualizar.mutate).toHaveBeenCalledWith(
      { id: "s1", dados: { nome: "Comercial", recebeDaTriagem: true, ativo: true } },
      expect.anything(),
    );
  });

  it("sem nenhum setor explica e leva ao campo de criar", () => {
    funcionalidades = ["setores"];
    visao = { setores: [], atribuicoes: [] };
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));

    expect(screen.getByText(TEXTOS_SETORES.vazioAjuda)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_SETORES.criarPrimeiro }));
    expect(screen.getByLabelText(TEXTOS_SETORES.nome)).toHaveFocus();
  });
});

describe("Setor no Novo usuário", () => {
  const f = TEXTOS_GESTAO.formulario;
  const gestor = () => minhasDe("GESTOR", ["equipe.editar", "equipe.criar"]);
  const campoSetor = () => screen.queryByRole("combobox", { name: TEXTOS_SETORES.colunaSetor });
  const botaoCriar = () => screen.getByRole("button", { name: TEXTOS_GESTAO.v2.criarUsuario });

  function preencherFormulario() {
    fireEvent.change(screen.getByLabelText(f.nome), { target: { value: "Bia Nova" } });
    fireEvent.change(screen.getByLabelText(f.email), { target: { value: "bia@example.invalid" } });
    fireEvent.change(screen.getByLabelText(f.senha), { target: { value: "sintetica-123" } });
  }

  async function escolherSetor(nome: string) {
    fireEvent.click(campoSetor()!);
    const opcao = await screen.findByRole("option", { name: nome });
    fireEvent.pointerDown(opcao, { pointerType: "mouse" });
    fireEvent.click(opcao);
  }

  /** O backend cria e devolve o usuário; o formulário segue daí. */
  const responderCriacao = () => act(() => criarUsuario.mutate.mock.calls[0][1].onSuccess({ id: "bia" }));

  beforeEach(() => { funcionalidades = ["setores"]; });

  it("vem antes de Função, com Nenhum, e só oferece setores ativos", async () => {
    visao.setores[1].ativo = false;
    renderizar(gestor(), true);

    expect(campoSetor()).toHaveTextContent(TEXTOS_SETORES.nenhum);
    expect(campoSetor()!.compareDocumentPosition(screen.getByRole("group", { name: f.funcao })))
      .toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    fireEvent.click(campoSetor()!);
    await screen.findByRole("option", { name: "Vendas" });
    expect(screen.queryByRole("option", { name: "Diretoria" })).not.toBeInTheDocument();
  });

  it("com Nenhum cria e não chama a atribuição", () => {
    renderizar(gestor(), true);
    preencherFormulario();
    fireEvent.click(botaoCriar());
    responderCriacao();

    expect(atribuir.mutate).not.toHaveBeenCalled();
    expect(fecharNovo).toHaveBeenCalledOnce();
    expect(screen.queryByText(TEXTOS_SETORES.usuarioSemSetor)).not.toBeInTheDocument();
  });

  it("com setor, cria e só depois atribui", async () => {
    renderizar(gestor(), true);
    preencherFormulario();
    await escolherSetor("Vendas");
    fireEvent.click(botaoCriar());
    expect(criarUsuario.mutate.mock.calls[0][0]).not.toHaveProperty("setorId");
    expect(atribuir.mutate).not.toHaveBeenCalled();

    responderCriacao();
    expect(atribuir.mutate).toHaveBeenCalledWith({ usuarioId: "bia", setorId: "s1" }, expect.anything());
    expect(fecharNovo).not.toHaveBeenCalled();
    act(() => atribuir.mutate.mock.calls[0][1].onSuccess());
    expect(fecharNovo).toHaveBeenCalledOnce();
  });

  it("falha só na atribuição: fecha, avisa e não cria de novo", async () => {
    renderizar(gestor(), true);
    preencherFormulario();
    await escolherSetor("Vendas");
    fireEvent.click(botaoCriar());
    responderCriacao();
    act(() => atribuir.mutate.mock.calls[0][1].onError(new Error("indisponivel")));

    expect(fecharNovo).toHaveBeenCalledOnce();
    expect(criarUsuario.mutate).toHaveBeenCalledOnce();
    expect(screen.getByText(TEXTOS_SETORES.usuarioSemSetor)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_SETORES.fecharAviso, hidden: true }));
    expect(screen.queryByText(TEXTOS_SETORES.usuarioSemSetor)).not.toBeInTheDocument();
  });

  it("sem permissão de atribuir, ou com setores desligados, o campo some", () => {
    const { unmount } = renderizar(minhasDe("SUBGESTOR", ["equipe.criar"]), true);
    expect(campoSetor()).not.toBeInTheDocument();
    expect(screen.queryByText(TEXTOS_SETORES.semAtivo)).not.toBeInTheDocument();
    unmount();

    funcionalidades = [];
    renderizar(gestor(), true);
    expect(campoSetor()).not.toBeInTheDocument();
  });

  it("sem setor ativo mostra o link que fecha o diálogo e leva ao painel", async () => {
    visao.setores.forEach((setor) => { setor.ativo = false; });
    renderizar(gestor(), true);

    expect(campoSetor()).not.toBeInTheDocument();
    expect(screen.getByText(TEXTOS_SETORES.semAtivo)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: TEXTOS_SETORES.irCriar }));
    expect(fecharNovo).toHaveBeenCalledOnce();
  });

  it("valida e-mail e senha no próprio campo e só então libera Criar", () => {
    renderizar(gestor(), true);
    preencherFormulario();
    expect(botaoCriar()).toBeEnabled();

    const email = screen.getByLabelText(f.email);
    fireEvent.change(email, { target: { value: "bia" } });
    expect(screen.queryByText(f.emailInvalido)).not.toBeInTheDocument();
    fireEvent.blur(email);
    expect(email).toHaveAccessibleDescription(f.emailInvalido);
    expect(email).toBeInvalid();
    expect(botaoCriar()).toBeDisabled();

    const senha = screen.getByLabelText(f.senha);
    fireEvent.change(senha, { target: { value: "curta" } });
    fireEvent.blur(senha);
    expect(senha).toHaveAccessibleDescription(/pelo menos 8 caracteres/);
  });
});
