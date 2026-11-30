import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";
import { GestaoTextosSchema } from "@/lib/config/schema-gestao";
import type { Catalogo, MinhasPermissoes, Perfil, PermissoesDeUsuario, ResumoDeUsuario } from "@/lib/gestao/types";

const TEXTOS = GestaoTextosSchema.parse(undefined);

vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => ({ gestao: TEXTOS, equipe: {} }) }));
let parametros = new URLSearchParams();
let funcionalidades: string[] = [];
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => parametros,
}));
vi.mock("@/lib/config/use-funcionalidades", () => ({ useFuncionalidadesHabilitadas: () => ({ data: funcionalidades }) }));
vi.mock("./aba-equipe", () => ({ AbaEquipe: () => <div>aba equipe</div> }));
vi.mock("@/components/shell/cabecalho-lista-v2", () => ({ CabecalhoListaV2: () => null }));

const salvarPerfil = { mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null as unknown };
const salvarExcecoes = { mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null as unknown };
const restaurar = { mutate: vi.fn(), reset: vi.fn(), isPending: false, error: null as unknown };
let minhas: MinhasPermissoes;
let perfis: Perfil[];
let excecaoOperadorClientes: boolean | null;
let carregandoPerfis: boolean;
let carregandoDetalhe: boolean;

const CATALOGO: Catalogo = {
  modulos: [
    {
      id: "atendimentos", nivelMinimoPermitido: "VER", flag: null,
      nivelMaximoPorPapel: { ATENDENTE: "GERENCIAR", OPERADOR: "GERENCIAR", SUBGESTOR: "GERENCIAR", GESTOR: "GERENCIAR", ADMINISTRADOR: "GERENCIAR" },
      nivelPadraoPorPapel: { ATENDENTE: "GERENCIAR", OPERADOR: "GERENCIAR", SUBGESTOR: "GERENCIAR", GESTOR: "GERENCIAR", ADMINISTRADOR: "GERENCIAR" },
    },
    {
      id: "tags", nivelMinimoPermitido: "VER", flag: null,
      nivelMaximoPorPapel: { ATENDENTE: "EDITAR", OPERADOR: "EDITAR", SUBGESTOR: "GERENCIAR", GESTOR: "GERENCIAR", ADMINISTRADOR: "GERENCIAR" },
      nivelPadraoPorPapel: { ATENDENTE: "EDITAR", OPERADOR: "EDITAR", SUBGESTOR: "GERENCIAR", GESTOR: "GERENCIAR", ADMINISTRADOR: "GERENCIAR" },
    },
  ],
  capacidades: [
    { id: "atendimentos.ver", modulo: "atendimentos", nivelMinimo: "VER", tipo: "ALCANCE_ESTRUTURAL", sensivel: false, teto: ["ATENDENTE", "SUBGESTOR", "GESTOR", "ADMINISTRADOR"], delegavel: false, dependencias: [], alcancePorPapel: { ATENDENTE: "MEUS", SUBGESTOR: "TODOS", GESTOR: "TODOS", ADMINISTRADOR: "TODOS" } },
    { id: "atendimentos.finalizar", modulo: "atendimentos", nivelMinimo: "EDITAR", tipo: "ACAO", sensivel: false, teto: ["ATENDENTE", "SUBGESTOR", "GESTOR", "ADMINISTRADOR"], delegavel: true, dependencias: [], alcancePorPapel: {} },
    { id: "atendimentos.finalizar_lote", modulo: "atendimentos", nivelMinimo: "GERENCIAR", tipo: "ACAO", sensivel: true, teto: ["ATENDENTE", "SUBGESTOR", "GESTOR", "ADMINISTRADOR"], delegavel: false, dependencias: ["atendimentos.finalizar"], alcancePorPapel: {} },
    { id: "tags.aplicar", modulo: "tags", nivelMinimo: "EDITAR", tipo: "ACAO", sensivel: false, teto: ["ATENDENTE", "SUBGESTOR", "GESTOR", "ADMINISTRADOR"], delegavel: true, dependencias: [], alcancePorPapel: {} },
    { id: "tags.criar", modulo: "tags", nivelMinimo: "GERENCIAR", tipo: "ACAO", sensivel: false, teto: ["SUBGESTOR", "GESTOR", "ADMINISTRADOR"], delegavel: false, dependencias: [], alcancePorPapel: {} },
  ],
};

function perfil(papel: Perfil["papel"], fixo = false, editavel = !fixo): Perfil {
  const noTeto = (id: string) => CATALOGO.capacidades.find((c) => c.id === id)!.teto.includes(papel);
  return {
    papel, fixo, revisao: 3, usuarios: papel === "ATENDENTE" ? 6 : 1, permitidas: 2, total: 2, editavel,
    modulos: CATALOGO.modulos.map((m) => ({ id: m.id, doPerfil: m.nivelPadraoPorPapel[papel], excecao: null, efetivo: m.nivelPadraoPorPapel[papel], minimo: m.nivelMinimoPermitido, maximo: m.nivelMaximoPorPapel[papel] })),
    capacidades: CATALOGO.capacidades.map((c) => {
      const flagDesligada = c.modulo === "chat_interno" && !funcionalidades.includes("chat_interno");
      return {
        id: c.id, doPerfil: c.tipo === "ACAO" && noTeto(c.id) ? true : null, excecao: null,
        permitido: !flagDesligada && noTeto(c.id),
        motivo: flagDesligada ? "FLAG_DESLIGADA" : noTeto(c.id) ? "PERMITIDO" : "TETO_DO_PAPEL",
        origem: "PERFIL", alcance: c.alcancePorPapel[papel] ?? null, alteravel: !flagDesligada,
      };
    }),
  };
}

const EQUIPE: ResumoDeUsuario[] = [
  { id: "g", nome: "Gil Gestor", email: "g@x", papel: "GESTOR", ativo: true, fotoUrl: null, excecoes: 0, editavel: false },
  { id: "a", nome: "Ana Atendente", email: "a@x", papel: "ATENDENTE", ativo: true, fotoUrl: null, excecoes: 1, editavel: true },
];

function detalheDoUsuario(id: string): PermissoesDeUsuario | undefined {
  const usuario = EQUIPE.find((u) => u.id === id);
  if (!usuario) return undefined;
  const p = perfil(usuario.papel, usuario.papel === "GESTOR" || usuario.papel === "ADMINISTRADOR", usuario.editavel);
  return {
    usuario, revisao: 5, revisaoDoPerfil: 3, fixo: p.fixo, modulos: p.modulos,
    capacidades: p.capacidades.map((c) => {
      if (id === "op" && c.id === "clientes.acessar" && excecaoOperadorClientes !== null) {
        return { ...c, excecao: excecaoOperadorClientes, permitido: excecaoOperadorClientes,
          motivo: excecaoOperadorClientes ? "PERMITIDO" : "DESLIGADO", origem: "EXCECAO" };
      }
      return id === "a" && c.id === "tags.aplicar"
        ? { ...c, excecao: false, permitido: false, motivo: "DESLIGADO", origem: "EXCECAO" } : c;
    }),
  };
}

vi.mock("@/lib/gestao/use-gestao", () => ({
  CHAVE_GESTAO: ["gestao"],
  useMinhasPermissoes: () => ({ isLoading: false, isError: false, data: minhas, refetch: vi.fn() }),
  useCatalogo: () => ({ isLoading: false, isError: false, data: CATALOGO, refetch: vi.fn() }),
  usePerfis: () => ({ isLoading: carregandoPerfis, isError: false, data: carregandoPerfis ? undefined : perfis, refetch: vi.fn() }),
  usePermissoesDaEquipe: () => ({ isLoading: false, isError: false, data: EQUIPE, refetch: vi.fn() }),
  usePermissoesDeUsuario: (id: string) => ({
    isLoading: carregandoDetalhe, isError: false, data: carregandoDetalhe ? undefined : detalheDoUsuario(id), refetch: vi.fn(),
  }),
  useSalvarPerfil: () => salvarPerfil,
  useSalvarExcecoes: () => salvarExcecoes,
  useRestaurarPadrao: () => restaurar,
}));
vi.mock("@/lib/equipe/use-equipe", () => ({ useEquipe: () => ({ data: [] }) }));

import { AbaExcecoes } from "./aba-excecoes";
import { AbaPermissoes } from "./aba-permissoes";
import { PaginaGestao } from "./pagina-gestao";

function minhasDe(papel: MinhasPermissoes["papel"], acessaGestao: boolean): MinhasPermissoes {
  return { usuarioId: "eu", papel, revisao: 1, acessaGestao, editaPerfis: papel === "GESTOR", editaExcecoes: papel === "GESTOR", capacidades: {} };
}

/** SUBGESTOR com `equipe.perfis`: o backend devolve só o perfil ATENDENTE como editável. */
function subgestorQueEditaPerfis(permitidas: string[]): void {
  minhas = {
    ...minhasDe("SUBGESTOR", true),
    editaPerfis: true,
    capacidades: Object.fromEntries(permitidas.map((id) => [id, { permitido: true, motivo: "PERMITIDO" as const, alcance: null }])),
  };
  perfis = [perfil("GESTOR", true), perfil("SUBGESTOR", false, false), perfil("ATENDENTE", false, true)];
}

beforeEach(() => {
  vi.clearAllMocks();
  salvarPerfil.error = null;
  salvarExcecoes.error = null;
  minhas = minhasDe("GESTOR", true);
  perfis = [perfil("GESTOR", true), perfil("SUBGESTOR"), perfil("ATENDENTE")];
  excecaoOperadorClientes = null;
  carregandoPerfis = false;
  carregandoDetalhe = false;
  parametros = new URLSearchParams();
  funcionalidades = [];
});

describe("Gestão", () => {
  describe("acessos de conversa", () => {
    const nomeClientes = TEXTOS.capacidades["clientes.acessar"];
    const nomeChatInterno = TEXTOS.capacidades["chat_interno.usar"];
    const nomeNivel = `Nível de ${nomeClientes}`;

    beforeEach(() => {
      funcionalidades = ["gestao_excecoes", "chat_interno"];
      const papeis = ["ATENDENTE", "OPERADOR", "SUBGESTOR", "GESTOR", "ADMINISTRADOR"] as const;
      const niveis = { ATENDENTE: "VER", OPERADOR: "VER", SUBGESTOR: "VER", GESTOR: "VER", ADMINISTRADOR: "VER" } as const;
      CATALOGO.modulos.push({
        id: "chat_interno", flag: "chat_interno", nivelMinimoPermitido: "VER",
        nivelPadraoPorPapel: niveis, nivelMaximoPorPapel: niveis,
      });
      for (const [id, modulo] of [["clientes.acessar", "atendimentos"], ["chat_interno.usar", "chat_interno"]]) {
        CATALOGO.capacidades.push({
          id, modulo, tipo: "ACAO", nivelMinimo: "VER", sensivel: true, delegavel: false,
          teto: [...papeis], alcancePorPapel: {}, dependencias: [],
        });
      }
      perfis = [...perfis.map((p) => perfil(p.papel, p.fixo, p.editavel)), perfil("OPERADOR")];
      EQUIPE.push({ id: "op", nome: "Operador da fábrica", email: "op@x", papel: "OPERADOR",
        ativo: true, fotoUrl: null, excecoes: 0, editavel: true });
    });

    afterEach(() => {
      CATALOGO.modulos.pop();
      CATALOGO.capacidades.splice(-2);
      EQUIPE.pop();
    });

    it("permite manter o Chat interno ligado ao negar clientes apenas ao Operador selecionado", () => {
      const elemento = <AbaExcecoes textos={TEXTOS} minhas={minhas} usuarioInicial="op" embutida onSujoChange={vi.fn()} />;
      const tela = render(elemento);
      const [linhaClientes, linhaChat] = linhasDeConversa();
      const clientes = within(linhaClientes).getByRole("radiogroup", { name: nomeClientes });
      const interno = within(linhaChat).getByRole("radiogroup", { name: nomeChatInterno });
      expect(within(linhaClientes).getByRole("radiogroup", { name: nomeNivel })).toBeInTheDocument();
      expect(within(linhaChat).getAllByRole("radiogroup")).toEqual([interno]);
      const semClientes = within(clientes).getByRole("radio", { name: "Sem acesso" });
      expect(semClientes).not.toHaveAttribute("aria-disabled", "true");
      fireEvent.click(semClientes);
      expect(semClientes).toBeChecked();
      expect(within(linhaClientes).queryByRole("radiogroup", { name: nomeNivel })).not.toBeInTheDocument();
      expect(within(linhaClientes).getByText(/Nível configurado: Gerenciar. Não se aplica/)).toBeInTheDocument();
      fireEvent.click(within(linhaClientes).getByText(TEXTOS.permissoes.acessosDeConversa.acoes));
      const finalizar = within(linhaClientes).getByRole("switch", { name: TEXTOS.capacidades["atendimentos.finalizar"] });
      expect(finalizar).toHaveAttribute("aria-disabled", "true");
      expect(finalizar).not.toBeChecked();
      expect(within(interno).getByRole("radio", { name: "Com acesso" })).toBeChecked();
      fireEvent.click(screen.getByRole("button", { name: TEXTOS.barra.salvar }));
      expect(salvarExcecoes.mutate).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: TEXTOS.barra.sensivelConfirmar }));
      expect(salvarExcecoes.mutate).toHaveBeenCalledWith(expect.objectContaining({
        id: "op", revisao: 5, rascunho: { niveis: {}, acoes: { "clientes.acessar": false } },
      }), expect.anything());
      expect(salvarPerfil.mutate).not.toHaveBeenCalled();
      // Reabertura consulta a exceção gravada; o nível original continua armazenado.
      tela.unmount();
      excecaoOperadorClientes = false;
      render(elemento);
      const [clientesReabertos] = linhasDeConversa();
      expect(within(clientesReabertos).getByRole("radio", { name: "Sem acesso" })).toBeChecked();
      fireEvent.click(within(clientesReabertos).getByRole("radio", { name: "Com acesso" }));
      expect(within(within(clientesReabertos).getByRole("radiogroup", { name: nomeNivel }))
        .getByRole("radio", { name: "Gerenciar" })).toBeChecked();
    });

    it("permite negar Chat interno no perfil sem mudar acesso a clientes nem nível de Atendimentos", () => {
      const elemento = <AbaPermissoes textos={TEXTOS} minhas={minhas} papelInicial="OPERADOR" layoutV2 onSujoChange={vi.fn()} />;
      const tela = render(elemento);
      const [linhaClientes, linhaChat] = linhasDeConversa();
      const clientes = within(linhaClientes).getByRole("radiogroup", { name: nomeClientes });
      const interno = within(linhaChat).getByRole("radiogroup", { name: nomeChatInterno });
      const niveis = within(linhaClientes).getByRole("radiogroup", { name: nomeNivel });
      expect(within(niveis).getByRole("radio", { name: "Sem acesso" })).toBeDisabled();
      expect(within(linhaChat).getAllByRole("radiogroup")).toEqual([interno]);
      fireEvent.click(within(interno).getByRole("radio", { name: "Sem acesso" }));
      expect(within(clientes).getByRole("radio", { name: "Com acesso" })).toBeChecked();
      fireEvent.click(screen.getByRole("button", { name: TEXTOS.barra.salvar }));
      fireEvent.click(screen.getByRole("button", { name: TEXTOS.barra.sensivelConfirmar }));
      expect(salvarPerfil.mutate).toHaveBeenCalledWith(expect.objectContaining({
        papel: "OPERADOR", rascunho: expect.objectContaining({
          acoes: expect.objectContaining({ "clientes.acessar": true, "chat_interno.usar": false }),
          niveis: expect.objectContaining({ atendimentos: "GERENCIAR", chat_interno: "VER" }),
        }),
      }), expect.anything());
      tela.unmount();
      perfis = perfis.map((p) => p.papel !== "OPERADOR" ? p : {
        ...p,
        capacidades: p.capacidades.map((c) => c.id === "chat_interno.usar"
          ? { ...c, doPerfil: false, permitido: false, motivo: "DESLIGADO" } : c),
      });
      render(elemento);
      const [clientesReabertos, chatReaberto] = linhasDeConversa();
      expect(within(within(clientesReabertos).getByRole("radiogroup", { name: nomeClientes }))
        .getByRole("radio", { name: "Com acesso" })).toBeChecked();
      expect(within(chatReaberto).getByRole("radio", { name: "Sem acesso" })).toBeChecked();
    });

    it("o Chat interno indisponível na instância não aparece como concedido nem editável", () => {
      funcionalidades = ["gestao_excecoes"];
      perfis = [perfil("OPERADOR")];
      render(<AbaPermissoes textos={TEXTOS} minhas={minhas} papelInicial="OPERADOR" onSujoChange={vi.fn()} />);
      const interno = screen.getByRole("radiogroup", { name: nomeChatInterno });
      expect(interno).toHaveAccessibleDescription(/Módulo desligado nesta instância/);
      expect(within(interno).getByRole("radio", { name: "Sem acesso" })).toBeChecked();
      const conceder = within(interno).getByRole("radio", { name: "Com acesso" });
      expect(conceder).toHaveAttribute("aria-disabled", "true");
      fireEvent.click(conceder);
      expect(salvarPerfil.mutate).not.toHaveBeenCalled();
    });

    it("mantém os dois controles fora da alçada do subgestor, mesmo com edição delegada do perfil", () => {
      subgestorQueEditaPerfis(["clientes.acessar", "chat_interno.usar"]);
      render(<AbaPermissoes textos={TEXTOS} minhas={minhas} papelInicial="ATENDENTE" onSujoChange={vi.fn()} />);
      for (const nome of [nomeClientes, nomeChatInterno]) {
        const controle = screen.getByRole("radiogroup", { name: nome });
        expect(controle).toHaveAccessibleDescription(/Fora do que foi delegado/);
        expect(within(controle).getByRole("radio", { name: "Sem acesso" })).toHaveAttribute("aria-disabled", "true");
      }
    });

    it("só mostra as duas linhas após carregar o perfil ou a exceção, sem opções transitórias", () => {
      carregandoPerfis = true;
      carregandoDetalhe = true;
      const elementoPerfil = () => <AbaPermissoes textos={TEXTOS} minhas={minhas} papelInicial="OPERADOR" onSujoChange={vi.fn()} />;
      const elementoExcecao = () => <AbaExcecoes textos={TEXTOS} minhas={minhas} usuarioInicial="op" embutida onSujoChange={vi.fn()} />;
      const tela = render(elementoPerfil());
      expect(screen.queryByRole("rowheader", { name: new RegExp(nomeClientes) })).not.toBeInTheDocument();
      carregandoPerfis = false;
      tela.rerender(elementoPerfil());
      linhasDeConversa();
      tela.rerender(elementoExcecao());
      expect(screen.queryByRole("rowheader", { name: new RegExp(nomeClientes) })).not.toBeInTheDocument();
      carregandoDetalhe = false;
      tela.rerender(elementoExcecao());
      linhasDeConversa();
    });

    it("busca, expandir e recolher continuam operando na própria linha de clientes", () => {
      render(<AbaPermissoes textos={TEXTOS} minhas={minhas} papelInicial="ATENDENTE" layoutV2 onSujoChange={vi.fn()} />);
      const verificarAcao = () => {
        const linha = screen.getByRole("rowheader", { name: new RegExp(nomeClientes) }).closest("tr")!;
        return within(linha).queryByRole("switch", { name: TEXTOS.capacidades["atendimentos.finalizar"] });
      };
      expect(verificarAcao()).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: TEXTOS.v2.expandir }));
      expect(verificarAcao()).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: TEXTOS.v2.recolher }));
      expect(verificarAcao()).not.toBeInTheDocument();
      fireEvent.change(screen.getByPlaceholderText(TEXTOS.v2.buscaPermissao), { target: { value: "atendimentos.finalizar" } });
      expect(verificarAcao()).toBeInTheDocument();
      expect(screen.queryByRole("rowheader", { name: new RegExp(nomeChatInterno) })).not.toBeInTheDocument();
    });

    function linhasDeConversa() {
      const linhas = [nomeClientes, nomeChatInterno].map((nome) => {
        const cabecalho = screen.getByRole("rowheader", { name: new RegExp(nome) });
        const linha = cabecalho.closest("tr");
        if (!linha) throw new Error(`Permissão fora da tabela: ${nome}`);
        return linha;
      });
      expect(linhas[0].nextElementSibling).toBe(linhas[1]);
      expect(screen.queryByRole("rowheader", { name: TEXTOS.modulos.atendimentos.rotulo })).not.toBeInTheDocument();
      return linhas;
    }
  });
  it("expande, busca e grava ações no painel V2 sem trocar o perfil selecionado", () => {
    render(<AbaPermissoes layoutV2 textos={TEXTOS} minhas={minhas} onSujoChange={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Permissões do perfil Atendente" })).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: TEXTOS.capacidades["tags.aplicar"] })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Expandir tudo" }));
    expect(screen.getByRole("switch", { name: TEXTOS.capacidades["tags.aplicar"] })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Recolher tudo" }));
    expect(screen.queryByRole("switch", { name: TEXTOS.capacidades["tags.aplicar"] })).not.toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText(TEXTOS.v2.buscaPermissao), { target: { value: "tags.aplicar" } });
    fireEvent.click(screen.getByRole("switch", { name: TEXTOS.capacidades["tags.aplicar"] }));
    fireEvent.click(screen.getByRole("button", { name: TEXTOS.barra.salvar }));
    expect(salvarPerfil.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ papel: "ATENDENTE", revisao: 3,
        rascunho: expect.objectContaining({ acoes: expect.objectContaining({ "tags.aplicar": false }) }) }),
      expect.anything(),
    );
  });

  it("Operador é configurável, sem acesso próprio à Gestão", () => {
    perfis.push(perfil("OPERADOR"));
    render(<AbaPermissoes textos={TEXTOS} minhas={minhas} papelInicial="OPERADOR" onSujoChange={vi.fn()} />);
    expect(screen.getByText(TEXTOS.papeis.OPERADOR)).toBeInTheDocument();
    const criar = screen.getByRole("switch", { name: TEXTOS.capacidades["tags.criar"] });
    expect(criar).toHaveAttribute("aria-disabled", "true");
  });

  it("Operador logado não acessa Gestão", () => {
    minhas = minhasDe("OPERADOR", false);
    render(<PaginaGestao />);
    expect(screen.getByRole("alert")).toHaveTextContent(TEXTOS.semAcesso);
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("catálogo antigo ganha rótulos das novas capacidades sem apagar textos personalizados", () => {
    const compativel = GestaoTextosSchema.parse({ capacidades: { "tags.aplicar": "Texto personalizado" } });
    expect(compativel.capacidades["tags.aplicar"]).toBe("Texto personalizado");
    expect(compativel.capacidades["atendimentos.receber_de_operador"]).toBeTruthy();
    expect(compativel.papeis.OPERADOR).toBe("Operador");
  });
  it("Campanhas aparece no catálogo da Gestão e permite revogar a leitura do subgestor", () => {
    CATALOGO.modulos.push({
      id: "campanhas", nivelMinimoPermitido: "SEM_ACESSO", flag: "campanhas",
      nivelMaximoPorPapel: { ATENDENTE: "SEM_ACESSO", OPERADOR: "SEM_ACESSO", SUBGESTOR: "EDITAR", GESTOR: "EDITAR", ADMINISTRADOR: "GERENCIAR" },
      nivelPadraoPorPapel: { ATENDENTE: "SEM_ACESSO", OPERADOR: "SEM_ACESSO", SUBGESTOR: "EDITAR", GESTOR: "EDITAR", ADMINISTRADOR: "GERENCIAR" },
    });
    CATALOGO.capacidades.push({
      id: "campanhas.ver", modulo: "campanhas", nivelMinimo: "VER", tipo: "ACAO", sensivel: false,
      teto: ["SUBGESTOR", "GESTOR", "ADMINISTRADOR"], delegavel: false, dependencias: [], alcancePorPapel: {},
    });
    try {
      funcionalidades = ["campanhas"];
      perfis = [perfil("GESTOR", true), perfil("SUBGESTOR"), perfil("ATENDENTE")];
      render(<AbaPermissoes textos={TEXTOS} minhas={minhas} papelInicial="SUBGESTOR" onSujoChange={vi.fn()} />);
      expect(screen.getByText(TEXTOS.modulos.campanhas.rotulo)).toBeInTheDocument();
      const leitura = screen.getByRole("switch", { name: TEXTOS.capacidades["campanhas.ver"] });
      expect(leitura).toHaveAttribute("aria-checked", "true");
      fireEvent.click(leitura);
      fireEvent.click(screen.getByRole("button", { name: TEXTOS.barra.salvar }));
      expect(salvarPerfil.mutate).toHaveBeenCalledWith(
        expect.objectContaining({ papel: "SUBGESTOR", rascunho: expect.objectContaining({ acoes: expect.objectContaining({ "campanhas.ver": false }) }) }),
        expect.anything(),
      );
    } finally {
      CATALOGO.capacidades.pop();
      CATALOGO.modulos.pop();
    }
  });

  it("ATENDENTE não acessa: a página mostra o bloqueio vindo do backend, sem abas", () => {
    minhas = minhasDe("ATENDENTE", false);
    render(<PaginaGestao />);
    expect(screen.getByRole("alert")).toHaveTextContent(TEXTOS.semAcesso);
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
  });

  it("Configurações gerais aparece só para quem pode ver os parâmetros da automação", () => {
    subgestorQueEditaPerfis(["automacao.ver"]);
    render(<PaginaGestao />);
    expect(screen.getByRole("tab", { name: TEXTOS.abas.geral })).toBeInTheDocument();
  });

  it("no layout V2, Configurações gerais leva o selo Beta como Perfis de acesso", () => {
    funcionalidades = ["gestao_layout_v2"];
    subgestorQueEditaPerfis(["automacao.ver"]);
    render(<PaginaGestao />);
    const aba = screen.getAllByRole("tab").find((t) => t.textContent?.includes(TEXTOS.abas.geral));
    expect(aba).toBeDefined();
    expect(within(aba!).getByText(TEXTOS.v2.beta)).toBeInTheDocument();
  });

  it("selo reflete o papel real: Administrador não vira 'somente gestor'", () => {
    minhas = minhasDe("ADMINISTRADOR", true);
    render(<PaginaGestao />);
    expect(screen.getByText(TEXTOS.selo.administrador)).toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(3);
  });

  it("Permissões: estrutural aparece travado em Meus; fora do teto aparece bloqueado com motivo", () => {
    render(<AbaPermissoes textos={TEXTOS} minhas={minhas} papelInicial="ATENDENTE" onSujoChange={vi.fn()} />);
    expect(screen.getByText(TEXTOS.permissoes.motivos.ESTRUTURAL_MEUS)).toBeInTheDocument();
    const criar = screen.getByRole("switch", { name: TEXTOS.capacidades["tags.criar"] });
    expect(criar).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(TEXTOS.permissoes.motivos.TETO_DO_PAPEL)).toBeInTheDocument();
  });

  it("Permissões: mudar o nível gera rascunho; alteração sensível pede confirmação antes de salvar", () => {
    const onSujo = vi.fn();
    render(<AbaPermissoes textos={TEXTOS} minhas={minhas} papelInicial="SUBGESTOR" onSujoChange={onSujo} />);
    const niveis = screen.getByRole("radiogroup", { name: `Nível de ${TEXTOS.modulos.atendimentos.rotulo}` });
    fireEvent.click(within(niveis).getByRole("radio", { name: TEXTOS.permissoes.niveis.EDITAR }));
    expect(onSujo).toHaveBeenCalledWith(true);
    expect(screen.getByText(TEXTOS.barra.pendentes.replace("{n}", "2"))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: TEXTOS.barra.salvar }));
    expect(salvarPerfil.mutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: TEXTOS.barra.sensivelConfirmar }));
    expect(salvarPerfil.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ papel: "SUBGESTOR", revisao: 3 }),
      expect.anything(),
    );
  });

  it("Permissões: conflito 409 mantém o rascunho e oferece recarregar", () => {
    salvarPerfil.error = new ErroDeApi(409, { status: 409 }, "conflito");
    render(<AbaPermissoes textos={TEXTOS} minhas={minhas} papelInicial="SUBGESTOR" onSujoChange={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent(TEXTOS.barra.conflito);
    expect(screen.getByRole("button", { name: TEXTOS.barra.recarregar })).toBeInTheDocument();
  });

  it("Permissões: SUBGESTOR que edita perfis abre no de ATENDENTE, sem cópia; nível e ação só dentro da alçada", () => {
    subgestorQueEditaPerfis(["tags.aplicar"]);
    render(<AbaPermissoes textos={TEXTOS} minhas={minhas} onSujoChange={vi.fn()} />);

    expect(screen.getByRole("radio", { name: new RegExp(TEXTOS.papeis.ATENDENTE) })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(TEXTOS.permissoes.alcadaDelegada)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: new RegExp(TEXTOS.permissoes.copiar) })).not.toBeInTheDocument();
    // Tags em Ver só desliga "aplicar", que ele pode desligar; acima de Editar está fora do teto do atendente
    const tags = screen.getByRole("radiogroup", { name: `Nível de ${TEXTOS.modulos.tags.rotulo}` });
    expect(within(tags).getByRole("radio", { name: TEXTOS.permissoes.niveis.VER })).toBeEnabled();
    expect(within(tags).getByRole("radio", { name: TEXTOS.permissoes.niveis.GERENCIAR })).toBeDisabled();
    // Atendimentos abaixo de Gerenciar desligaria o lote, que não é delegável
    const atendimentos = screen.getByRole("radiogroup", { name: `Nível de ${TEXTOS.modulos.atendimentos.rotulo}` });
    expect(within(atendimentos).getByRole("radio", { name: TEXTOS.permissoes.niveis.EDITAR })).toBeDisabled();

    const lote = screen.getByRole("switch", { name: TEXTOS.capacidades["atendimentos.finalizar_lote"] });
    expect(lote).toHaveAttribute("aria-disabled", "true");
    expect(lote).toHaveAccessibleDescription(TEXTOS.excecoes.naoDelegavel);
    // desligar "finalizar" derrubaria o lote pela dependência: o motivo diz qual ação responde
    const finalizar = screen.getByRole("switch", { name: TEXTOS.capacidades["atendimentos.finalizar"] });
    expect(finalizar).toHaveAttribute("aria-disabled", "true");
    expect(finalizar).toHaveAccessibleDescription(
      TEXTOS.permissoes.cascata.replace("{acao}", TEXTOS.capacidades["atendimentos.finalizar_lote"]),
    );

    fireEvent.click(within(tags).getByRole("radio", { name: TEXTOS.permissoes.niveis.VER }));
    expect(screen.getByText(TEXTOS.barra.pendentes.replace("{n}", "2"))).toBeInTheDocument();

  });

  it("Permissões: SUBGESTOR delegado não liga no perfil o que ele mesmo não tem", () => {
    subgestorQueEditaPerfis([]);
    const atendente = perfis[2];
    perfis[2] = {
      ...atendente,
      capacidades: atendente.capacidades.map((c) => (c.id === "tags.aplicar" ? { ...c, doPerfil: false, permitido: false, motivo: "DESLIGADO" } : c)),
    };
    render(<AbaPermissoes textos={TEXTOS} minhas={minhas} onSujoChange={vi.fn()} />);

    const aplicar = screen.getByRole("switch", { name: TEXTOS.capacidades["tags.aplicar"] });
    expect(aplicar).toHaveAttribute("aria-disabled", "true");
    expect(aplicar).toHaveAccessibleDescription(TEXTOS.excecoes.semPermissaoPropria);
  });

  it("Permissões: SUBGESTOR no próprio perfil lê o motivo certo, não 'somente leitura' genérico", () => {
    subgestorQueEditaPerfis([]);
    render(<AbaPermissoes textos={TEXTOS} minhas={minhas} papelInicial="SUBGESTOR" onSujoChange={vi.fn()} />);
    expect(screen.getByText(TEXTOS.excecoes.proprio)).toBeInTheDocument();
    expect(screen.queryByText(TEXTOS.permissoes.somenteLeitura)).not.toBeInTheDocument();
    expect(screen.getByRole("switch", { name: TEXTOS.capacidades["tags.aplicar"] })).toHaveAttribute("aria-disabled", "true");
  });

  it("Exceções desligada: aba 'Em breve' inativa, e nem o link direto abre", () => {
    parametros = new URLSearchParams("aba=excecoes");
    render(<PaginaGestao />);
    const aba = screen.getByRole("tab", { name: new RegExp(TEXTOS.abas.excecoes) });
    expect(aba).toHaveTextContent(TEXTOS.abas.emBreve);
    expect(aba).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("aba equipe")).toBeInTheDocument();
  });

  it("Exceções ligada pela flag: aba normal, sem 'Em breve'", () => {
    funcionalidades = ["gestao_excecoes"];
    render(<PaginaGestao />);
    const aba = screen.getByRole("tab", { name: new RegExp(TEXTOS.abas.excecoes) });
    expect(aba).not.toHaveTextContent(TEXTOS.abas.emBreve);
    expect(aba).not.toHaveAttribute("aria-disabled", "true");
  });

  it("Exceções: linha personalizada tem selo e restauração individual; voltar ao padrão vira rascunho", () => {
    render(<AbaExcecoes textos={TEXTOS} minhas={minhas} usuarioInicial="a" onSujoChange={vi.fn()} />);
    expect(screen.getAllByText(TEXTOS.excecoes.personalizado).length).toBeGreaterThan(0);
    const restaurarTags = screen.getByRole("button", { name: `Restaurar o padrão de ${TEXTOS.capacidades["tags.aplicar"]}` });
    fireEvent.click(restaurarTags);
    expect(screen.getByText(TEXTOS.barra.pendente)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: TEXTOS.barra.salvar }));
    expect(restaurar.mutate).toHaveBeenCalledWith({ id: "a", revisao: 5 }, expect.anything());
  });

  it("Exceções: copiar de GESTOR aparece desabilitado com o motivo, nunca como operação irrestrita", () => {
    render(<AbaExcecoes textos={TEXTOS} minhas={minhas} usuarioInicial="a" onSujoChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("combobox", { name: TEXTOS.excecoes.copiarDe }));
    const opcao = screen.getByRole("option", { name: TEXTOS.excecoes.copiaIndisponivel.replace("{nome}", "Gil Gestor") });
    expect(opcao).toHaveAttribute("aria-disabled", "true");
  });
});
