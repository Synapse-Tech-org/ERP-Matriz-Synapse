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

  it("ligada, o setor do integrante aparece como chip e o botão de editar abre a lista", () => {
    funcionalidades = ["setores"];
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));

    const celula = screen.getByRole("button", { name: "Setores de Ana Atendente" }).closest("td")!;
    expect(within(celula).getByText("Vendas")).toBeInTheDocument();
    expect(within(celula).queryByText(TEXTOS_SETORES.semSetor)).not.toBeInTheDocument();
  });

  it("E255: marcar mais um setor grava o conjunto inteiro; desmarcar tira só aquele", async () => {
    funcionalidades = ["setores"];
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));

    fireEvent.click(screen.getByRole("button", { name: "Setores de Ana Atendente" }));
    const diretoria = await screen.findByRole("option", { name: "Diretoria" });
    expect(screen.getByRole("option", { name: "Vendas" })).toHaveAttribute("aria-selected", "true");
    expect(diretoria).toHaveAttribute("aria-selected", "false");

    fireEvent.click(diretoria);
    expect(atribuir.mutate).toHaveBeenLastCalledWith({ usuarioId: "ana", setorIds: ["s1", "s2"] });

    fireEvent.click(screen.getByRole("option", { name: "Vendas" }));
    expect(atribuir.mutate).toHaveBeenLastCalledWith({ usuarioId: "ana", setorIds: [] });
  });

  it("E255: quem está em dois setores tem uma linha só na equipe, os dois chips e aparece na lista de cada setor", () => {
    funcionalidades = ["setores"];
    visao.atribuicoes = [
      { usuarioId: "ana", setorId: "s1" },
      { usuarioId: "ana", setorId: "s2" },
    ];
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));

    expect(screen.getAllByText("Ana Atendente")).toHaveLength(1);
    const celula = screen.getByRole("button", { name: "Setores de Ana Atendente" }).closest("td")!;
    expect(within(celula).getByText("Vendas")).toBeInTheDocument();
    expect(within(celula).getByText("Diretoria")).toBeInTheDocument();

    const painel = screen.getByRole("region", { name: TEXTOS_SETORES.titulo });
    for (const setor of ["Vendas", "Diretoria"]) {
      const botao = within(painel).getByRole("button", { name: `Ver integrantes de ${setor}` });
      fireEvent.click(botao);
      const lista = document.getElementById(botao.getAttribute("aria-controls")!)!;
      expect(within(lista).getByText("Ana Atendente")).toBeInTheDocument();
    }
  });

  it("E255: abrir um setor sem ninguém avisa, e abrir de novo oculta a lista", () => {
    funcionalidades = ["setores"];
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));
    const painel = screen.getByRole("region", { name: TEXTOS_SETORES.titulo });

    fireEvent.click(within(painel).getByRole("button", { name: "Ver integrantes de Diretoria" }));
    expect(within(painel).getByText(TEXTOS_SETORES.semIntegrantes)).toBeInTheDocument();
    fireEvent.click(within(painel).getByRole("button", { name: "Ocultar integrantes de Diretoria" }));
    expect(within(painel).queryByText(TEXTOS_SETORES.semIntegrantes)).not.toBeInTheDocument();
  });

  it("E255: setor inativo que a pessoa já tem aparece marcado e atenuado; um inativo que ela não tem nem é oferecido", async () => {
    funcionalidades = ["setores"];
    visao.setores = [
      ...visao.setores,
      { id: "s3", nome: "Antigo", recebeDaTriagem: true, ativo: false, quantidadeDeUsuarios: 1 },
      { id: "s4", nome: "Extinto", recebeDaTriagem: true, ativo: false, quantidadeDeUsuarios: 0 },
    ];
    visao.atribuicoes = [
      { usuarioId: "ana", setorId: "s1" },
      { usuarioId: "ana", setorId: "s3" },
    ];
    renderizar(minhasDe("GESTOR", ["equipe.editar"]));

    fireEvent.click(screen.getByRole("button", { name: "Setores de Ana Atendente" }));
    const antigo = await screen.findByRole("option", { name: `Antigo · ${TEXTOS_SETORES.inativo}` });
    expect(antigo).toHaveAttribute("aria-selected", "true");
    expect(antigo.className).toContain("opacity-60");
    expect(screen.queryByRole("option", { name: new RegExp("Extinto") })).not.toBeInTheDocument();
  });

  it("sem equipe.editar o painel é só leitura e não oferece criar nem atribuir", () => {
    funcionalidades = ["setores"];
    renderizar(minhasDe("SUBGESTOR", ["equipe.ver"]));

    const painel = screen.getByRole("region", { name: TEXTOS_SETORES.titulo });
    expect(within(painel).getByText("Vendas")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: TEXTOS_SETORES.criar })).not.toBeInTheDocument();
    expect(screen.getByText(TEXTOS_SETORES.somenteGestao)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Setores de Ana Atendente" })).not.toBeInTheDocument();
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

  /** Campo múltiplo (E255): cada chamada marca mais um setor; o menu continua aberto entre elas. */
  async function escolherSetor(nome: string) {
    if (!screen.queryByRole("listbox")) fireEvent.click(campoSetor()!);
    fireEvent.click(await screen.findByRole("option", { name: nome }));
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
    expect(atribuir.mutate).toHaveBeenCalledWith({ usuarioId: "bia", setorIds: ["s1"] }, expect.anything());
    expect(fecharNovo).not.toHaveBeenCalled();
    act(() => atribuir.mutate.mock.calls[0][1].onSuccess());
    expect(fecharNovo).toHaveBeenCalledOnce();
  });

  it("E255: com dois setores marcados atribui os dois numa chamada só; desmarcar um tira da lista", async () => {
    renderizar(gestor(), true);
    preencherFormulario();
    await escolherSetor("Vendas");
    await escolherSetor("Diretoria");
    expect(campoSetor()).toHaveTextContent("Vendas, Diretoria");
    await escolherSetor("Vendas");
    expect(campoSetor()).toHaveTextContent("Diretoria");
    await escolherSetor("Vendas");
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    fireEvent.click(botaoCriar());
    responderCriacao();

    expect(atribuir.mutate).toHaveBeenCalledOnce();
    expect(atribuir.mutate).toHaveBeenCalledWith({ usuarioId: "bia", setorIds: ["s2", "s1"] }, expect.anything());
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
