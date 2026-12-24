import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TextosSchema } from "@/lib/config/schema";
import type { FiltroOperacional, SnapshotOperacional } from "@/lib/atendimento/painel-operacional";
import { AberturaDeLigacaoContext } from "@/lib/telefonia/use-telefonia";
import { definirCapacidadesDeTeste } from "@/test/capacidades-de-teste";

import { ListaConversas } from "./lista-conversas";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/http-client", () => ({ apiFetch: api }));
vi.mock("@/lib/auth/auth-store", () => ({ useAuthStore: (seletor: (s: unknown) => unknown) => seletor({ status: "autenticado", precisaTrocarSenha: false, papel: "GESTOR", usuarioId: "gestor-sintetico" }) }));
vi.mock("@/lib/gestao/use-gestao", () => ({ useMinhasPermissoes: () => ({ isError: false, data: {
  usuarioId: "gestor-sintetico", revisao: 1,
  capacidades: { "atendimentos.painel_operacional": { permitido: true } },
} }) }));
vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8"))) }));

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8")));
const j = textos.atendimentos.janelaFiltros;

function snapshot(): SnapshotOperacional {
  const agora = new Date();
  return { atualizadoEm: agora.toISOString(), finalizadosInicio: agora.toISOString(), finalizadosFim: new Date(agora.getTime() + 86_400_000).toISOString(), fuso: "America/Sao_Paulo", limiteMinutos: 20, proximaTransicaoEm: new Date(agora.getTime() + 60_000).toISOString(), equipe: [
    { atendenteId: "ana-sintetica", nome: "Ana Sintética", fotoUrl: null, papel: "ATENDENTE", presenca: "ONLINE", entrada: false, elegivel: true,
      contagens: { novasMensagens: 7, novasConversas: 3, ativos: 4, pendentes: 2, semResposta: 1, finalizados: 2, emAberto: 4, potenciais: 0, esperaDesde: null } },
    { atendenteId: null, nome: null, fotoUrl: null, papel: null, presenca: null, entrada: true, elegivel: false,
      contagens: { novasMensagens: 1, novasConversas: 1, ativos: 0, pendentes: 0, semResposta: 0, finalizados: 0, emAberto: 2, potenciais: 2, esperaDesde: null } },
  ] };
}

function renderizar(elemento: ReactNode) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={cache}>{elemento}</QueryClientProvider>);
}

type Opcoes = {
  filtro?: FiltroOperacional;
  ligacao?: () => void;
  aoFiltrar?: (filtro: FiltroOperacional | null, nome?: string) => void;
  aoVoltar?: () => void;
  aoNovo?: () => void;
};

function lista({ filtro, ligacao, aoFiltrar = vi.fn(), aoVoltar = vi.fn(), aoNovo = vi.fn() }: Opcoes = {}) {
  const elemento = <ListaConversas selecionadoId={null} visaoAtual="TODOS" filtroOperacional={filtro} painelOperacionalPermitido chatInternoHabilitado layoutV2
    onAbrirAtendimento={vi.fn()} onFiltroOperacionalAlterado={aoFiltrar} onVoltarPainel={aoVoltar} onNovoContato={aoNovo} />;
  return ligacao ? <AberturaDeLigacaoContext.Provider value={ligacao}>{elemento}</AberturaDeLigacaoContext.Provider> : elemento;
}

const acoes = () => document.querySelector<HTMLElement>('[data-slot="lista-conversas-acoes"]')!;
const ordem = () => Array.from(acoes().children).map((filho) => filho.getAttribute("data-slot"));
const janela = () => screen.findByRole("dialog", { name: j.titulo });
const abrirFiltros = () => fireEvent.click(within(acoes()).getByRole("button", { name: textos.atendimentos.lista.filtros }));

beforeEach(() => {
  api.mockReset();
  api.mockImplementation((url: string) => Promise.resolve(
    url.includes("/fila?") ? { itens: [], proximoCursor: null }
    : url.includes("/chat-interno/conversas") ? []
    : url.includes("/etapas") ? [] : snapshot()));
});

describe("header de Atendimentos V2 (E236 §6)", () => {
  it("segue a ordem do mockup: ⋯ e sino à esquerda; Filtros, Grupos, Painel, Nova ligação e + à direita", () => {
    renderizar(lista({ ligacao: vi.fn() }));
    expect(ordem()).toEqual(["lista-conversas-menu", "dashboard-sino", "lista-conversas-espaco", "lista-filtros",
      "lista-grupos-internos", "lista-visao-geral", "nova-ligacao", "novo-atendimento"]);
    expect(screen.getByRole("heading", { name: textos.menu.itens.atendimentos })).toHaveClass("sr-only");
  });

  it("sem a telefonia, o header não mostra Nova ligação", () => {
    renderizar(lista());
    expect(ordem()).not.toContain("nova-ligacao");
  });

  it("Painel de atendimentos leva ao mesmo destino do antigo clique no título e + abre o Novo atendimento", () => {
    const aoVoltar = vi.fn();
    const aoNovo = vi.fn();
    renderizar(lista({ aoVoltar, aoNovo }));
    const painel = within(acoes()).getByRole("button", { name: textos.painelOperacional.voltar });
    expect(painel).toHaveAttribute("title", textos.atendimentos.lista.painel);
    fireEvent.click(painel);
    expect(aoVoltar).toHaveBeenCalledOnce();
    fireEvent.click(within(acoes()).getByRole("button", { name: textos.atendimentos.novoContato.botao }));
    expect(aoNovo).toHaveBeenCalledOnce();
  });

  it("Filtros abre a janela; Novas mensagens filtra pelo sinal que o servidor já conhece e fecha a janela", async () => {
    const aoFiltrar = vi.fn();
    renderizar(lista({ aoFiltrar }));
    abrirFiltros();
    const popup = await janela();
    fireEvent.click(await within(popup).findByRole("button", { name: new RegExp(textos.painelOperacional.novas) }));
    expect(aoFiltrar).toHaveBeenCalledWith(expect.objectContaining({ recorte: "EM_ABERTO", sinal: "NOVAS" }), undefined);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: j.titulo })).not.toBeInTheDocument());
  });

  it("filtros sem suporte no servidor aparecem desabilitados, com o motivo", async () => {
    renderizar(lista());
    abrirFiltros();
    const popup = await janela();
    for (const rotulo of [j.esquecidos, j.novosHoje]) {
      const linha = within(popup).getByRole("button", { name: rotulo });
      expect(linha).toBeDisabled();
      expect(linha).toHaveAttribute("title", j.semSuporte);
    }
  });

  it("atendente e Fila de entrada usam os filtros existentes de dono e de entrada", async () => {
    const aoFiltrar = vi.fn();
    renderizar(lista({ aoFiltrar }));
    abrirFiltros();
    fireEvent.click(await within(await janela()).findByRole("button", { name: /Ana Sintética/ }));
    expect(aoFiltrar).toHaveBeenLastCalledWith(expect.objectContaining({ atendenteId: "ana-sintetica", entrada: false }), "Ana Sintética");

    await waitFor(() => expect(screen.queryByRole("dialog", { name: j.titulo })).not.toBeInTheDocument());
    abrirFiltros();
    fireEvent.click(await within(await janela()).findByRole("button", { name: new RegExp(textos.painelOperacional.entrada) }));
    expect(aoFiltrar).toHaveBeenLastCalledWith(expect.objectContaining({ atendenteId: undefined, entrada: true }), textos.painelOperacional.entrada);
  });

  it("o + dos chips abre a mesma janela, e Limpar filtros desfaz o filtro do painel", async () => {
    const aoFiltrar = vi.fn();
    renderizar(lista({ aoFiltrar, filtro: { recorte: "EM_ABERTO", sinal: "NOVAS" } }));
    fireEvent.click(screen.getByRole("button", { name: textos.atendimentos.lista.adicionarFiltro }));
    const popup = await janela();
    expect(within(popup).getByRole("button", { name: new RegExp(textos.painelOperacional.novas) })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(popup).getByRole("button", { name: textos.painelOperacional.limpar }));
    expect(aoFiltrar).toHaveBeenLastCalledWith(null);
  });

  it("com o painel e Finalizados na faixa de abas, o ⋯ não repete Ver finalizados e leva às configurações", async () => {
    definirCapacidadesDeTeste({ negadas: ["atendimentos.finalizar_lote"] });
    renderizar(lista());
    fireEvent.click(within(acoes()).getByRole("button", { name: textos.atendimentos.finalizar.todosMenu }));
    expect(await screen.findByRole("menuitem", { name: new RegExp(textos.atendimentos.lista.configuracoes) })).toHaveAttribute("href", "/gestao?aba=geral");
    expect(screen.queryByRole("menuitem", { name: textos.atendimentos.lista.finalizados })).not.toBeInTheDocument();
    expect(within(screen.getByRole("menu")).queryByText(textos.atendimentos.lista.menuTitulo)).not.toBeInTheDocument();
  });

  it("com Finalizados só no menu, o ⋯ oferece Ver finalizados", async () => {
    definirCapacidadesDeTeste({ negadas: ["atendimentos.finalizar_lote"] });
    renderizar(<ListaConversas selecionadoId={null} visaoAtual="TODOS" painelOperacionalPermitido finalizadosSoNoMenu layoutV2
      onAbrirAtendimento={vi.fn()} onFiltroOperacionalAlterado={vi.fn()} onVoltarPainel={vi.fn()} />);
    fireEvent.click(within(acoes()).getByRole("button", { name: textos.atendimentos.finalizar.todosMenu }));
    expect(await screen.findByRole("menuitem", { name: textos.atendimentos.lista.finalizados })).toBeInTheDocument();
  });

  const abrirMenu = () => fireEvent.click(within(acoes()).getByRole("button", { name: textos.atendimentos.finalizar.todosMenu }));
  // Por conteúdo parcial: o ícone de cada item entra no textContent como um caractere de fonte.
  const conferirItens = (rotulos: string[]) => {
    const itens = within(screen.getByRole("menu")).getAllByRole("menuitem");
    expect(itens).toHaveLength(rotulos.length);
    rotulos.forEach((rotulo, indice) => expect(itens[indice]).toHaveTextContent(rotulo));
  };
  const separador = () => screen.getByRole("menu").querySelector('[data-slot="dropdown-menu-separator"]');
  const listaComFinalizadosNoMenu = () => <ListaConversas selecionadoId={null} visaoAtual="TODOS" painelOperacionalPermitido
    finalizadosSoNoMenu layoutV2 onAbrirAtendimento={vi.fn()} onFiltroOperacionalAlterado={vi.fn()} onVoltarPainel={vi.fn()} />;

  it("com automacao.ver, Configurações de atendimento vem depois de Finalizados e Finalizar em massa (E243)", async () => {
    renderizar(listaComFinalizadosNoMenu());
    abrirMenu();
    await screen.findByRole("menu");
    conferirItens([textos.atendimentos.lista.finalizados, textos.atendimentos.finalizar.todos, textos.atendimentos.lista.configuracoes]);
    expect(separador()).toBeInTheDocument();
  });

  it.each([
    ["sem automacao.ver", { negadas: ["automacao.ver"] }],
    ["sem acesso à Gestão", { acessaGestao: false }],
  ])("%s, o item some sem deixar separador e os outros ficam iguais (E243)", async (_cenario, capacidades) => {
    definirCapacidadesDeTeste(capacidades);
    renderizar(listaComFinalizadosNoMenu());
    abrirMenu();
    await screen.findByRole("menu");
    conferirItens([textos.atendimentos.lista.finalizados, textos.atendimentos.finalizar.todos]);
    expect(separador()).not.toBeInTheDocument();
  });

  it("sem nenhum item para o perfil, o botão ⋯ não aparece (E243)", () => {
    definirCapacidadesDeTeste({ negadas: ["automacao.ver", "atendimentos.finalizar_lote"] });
    renderizar(lista());
    expect(ordem()[0]).toBe("dashboard-sino");
    expect(within(acoes()).queryByRole("button", { name: textos.atendimentos.finalizar.todosMenu })).not.toBeInTheDocument();
  });
});
