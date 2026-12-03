import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TextosSchema } from "@/lib/config/schema";
import { PainelOperacional, ListaFilaOperacional } from "./painel-operacional";
import { ListaConversas } from "./lista-conversas";
import { atualizarPainelDeAtendimentos, pedidoDaNotificacao } from "@/lib/atendimento/atualizacao-do-painel";
import { useFilaOperacional, useSnapshotOperacional, totalizarOperacional, parametrosOperacionais, type FiltroOperacional, type SnapshotOperacional } from "@/lib/atendimento/painel-operacional";
import type { VisaoAtendimento } from "@/lib/atendimento/types";

const acesso = vi.hoisted(() => ({ permitido: true, erro: false, revisao: 1 }));
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/http-client", () => ({ apiFetch: api }));
vi.mock("@/lib/auth/auth-store", () => ({ useAuthStore: (seletor: (s: unknown) => unknown) => seletor({ status: "autenticado", precisaTrocarSenha: false, papel: "GESTOR", usuarioId: "gestor-sintetico" }) }));
vi.mock("@/lib/gestao/use-gestao", () => ({ useMinhasPermissoes: () => ({ isError: acesso.erro, data: {
  usuarioId: "gestor-sintetico", revisao: acesso.revisao,
  capacidades: { "atendimentos.painel_operacional": { permitido: acesso.permitido } },
} }) }));
vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8"))) }));

function snapshot(): SnapshotOperacional {
  const agora = new Date();
  return { atualizadoEm: agora.toISOString(), finalizadosInicio: agora.toISOString(), finalizadosFim: new Date(agora.getTime() + 86_400_000).toISOString(), fuso: "America/Sao_Paulo", limiteMinutos: 20, proximaTransicaoEm: new Date(agora.getTime() + 60_000).toISOString(), equipe: [
    { atendenteId: "ana-sintetica", nome: "Ana Sintética", fotoUrl: null, papel: "ATENDENTE", presenca: "ONLINE", entrada: false, elegivel: true,
      contagens: { novasMensagens: 7, novasConversas: 3, ativos: 4, pendentes: 2, semResposta: 1, finalizados: 2, emAberto: 4, potenciais: 0, esperaDesde: new Date(agora.getTime() - 1_800_000).toISOString() } },
    { atendenteId: null, nome: null, fotoUrl: null, papel: null, presenca: null, entrada: true, elegivel: false,
      contagens: { novasMensagens: 1, novasConversas: 1, ativos: 0, pendentes: 0, semResposta: 0, finalizados: 0, emAberto: 2, potenciais: 2, esperaDesde: null } },
  ] };
}

function renderizar(elemento: React.ReactNode) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return { ...render(<QueryClientProvider client={cache}>{elemento}</QueryClientProvider>), cache };
}

beforeEach(() => {
  acesso.permitido = true;
  acesso.erro = false;
  acesso.revisao = 1;
  api.mockReset();
  api.mockImplementation((url: string) => Promise.resolve(url.includes("/fila?")
    ? { itens: [{ atendimentoId: "atendimento-real", leadId: "lead-real", leadNome: "Cliente Sintético", leadFotoUrl: null, leadEmpresa: "Empresa Sintética", naoLidas: 2 }], proximoCursor: null }
    : snapshot()));
});

describe("painel operacional com componentes reais", () => {
  it("fila operacional mantém a etapa e a marca pessoal Convidado só enquanto pendente", () => {
    const item = { atendimentoId: "atendimento", leadId: "lead", leadNome: "Cliente Sintético", leadFotoUrl: null,
      leadEmpresa: null, status: "EM_ATENDIMENTO", atendenteId: "ana", atendenteNome: "Ana",
      naoLidas: 0, atividadeEm: "2026-10-14T12:00:00Z", esperaDesde: null,
      etapaNome: "Negociação", convitePendente: true };
    const consulta = { data: { pages: [{ itens: [item], proximoCursor: null }], pageParams: [null] }, isLoading: false,
      isError: false, refetch: vi.fn(), hasNextPage: false, isFetchingNextPage: false, fetchNextPage: vi.fn() };
    const tela = renderizar(<ListaFilaOperacional consulta={consulta} onAbrir={vi.fn()} />);
    expect(screen.getByText("Convidado")).toBeInTheDocument();
    expect(screen.getByText("Negociação")).toBeInTheDocument();
    tela.rerender(<QueryClientProvider client={tela.cache}><ListaFilaOperacional
      consulta={{ ...consulta, data: { ...consulta.data, pages: [{ itens: [{ ...item, convitePendente: false }], proximoCursor: null }] } }} onAbrir={vi.fn()} />
    </QueryClientProvider>);
    expect(screen.queryByText("Convidado")).not.toBeInTheDocument();
    expect(screen.getByText("Negociação")).toBeInTheDocument();
  });
  it("transição temporal revalida contagem e fila sem duplicar a leitura de dois observadores", async () => {
    vi.useFakeTimers();
    api.mockImplementation((url: string) => {
      const corpo = snapshot();
      corpo.proximaTransicaoEm = new Date(Date.now() + 1_000).toISOString();
      return Promise.resolve(url.includes("/fila?") ? { itens: [], proximoCursor: null } : corpo);
    });
    function Sonda() { useSnapshotOperacional(true); useFilaOperacional({ recorte: "SEM_RESPOSTA" }, true); return null; }
    const tela = renderizar(<><Sonda /><Sonda /></>);
    try {
      await act(async () => { await vi.advanceTimersByTimeAsync(1); });
      expect(api.mock.calls.filter(([url]) => !url.includes("/fila?"))).toHaveLength(1);
      expect(api.mock.calls.filter(([url]) => url.includes("/fila?"))).toHaveLength(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(1_010); });
      expect(api.mock.calls.filter(([url]) => !url.includes("/fila?"))).toHaveLength(2);
      expect(api.mock.calls.filter(([url]) => url.includes("/fila?"))).toHaveLength(2);
    } finally {
      tela.unmount();
      vi.useRealTimers();
    }
  });
  it("resposta atrasada de outro filtro não substitui a fila atual e revogação esconde dados", async () => {
    let concluirAna!: (pagina: unknown) => void;
    api.mockImplementation((url: string) => url.includes("ana")
      ? new Promise(resolve => { concluirAna = resolve; })
      : Promise.resolve({ itens: [{ atendimentoId: "bruno-real", leadNome: "Fila Bruno" }], proximoCursor: null }));
    function Sonda({ dono }: { dono: string }) {
      const fila = useFilaOperacional({ atendenteId: dono }, true);
      return <div>{fila.data?.pages.flatMap(p => p.itens).map(i => i.leadNome).join(",") ?? "sem dados"}</div>;
    }
    const tela = renderizar(<Sonda dono="ana" />);
    await waitFor(() => expect(api).toHaveBeenCalledOnce());
    tela.rerender(<QueryClientProvider client={tela.cache}><Sonda dono="bruno" /></QueryClientProvider>);
    await screen.findByText("Fila Bruno");
    await act(async () => concluirAna({ itens: [{ atendimentoId: "ana-real", leadNome: "Fila Ana" }], proximoCursor: null }));
    expect(screen.getByText("Fila Bruno")).toBeInTheDocument();
    expect(screen.queryByText("Fila Ana")).not.toBeInTheDocument();
    acesso.permitido = false;
    tela.rerender(<QueryClientProvider client={tela.cache}><Sonda dono="bruno" /></QueryClientProvider>);
    expect(screen.getByText("sem dados")).toBeInTheDocument();
  });
  it("lista lateral usa a fila paginada e preserva o Chat Interno sem segunda inbox de clientes", async () => {
    const abrir = vi.fn();
    const abrirInterno = vi.fn();
    const voltar = vi.fn();
    api.mockImplementation((url: string) => Promise.resolve(
      url.includes("/fila?") ? { itens: [{ atendimentoId: "atendimento-real", leadId: "lead-real", leadNome: "Cliente Sintético", leadFotoUrl: null,
        leadEmpresa: "Empresa Sintética", naoLidas: 2, atividadeEm: "2026-10-14T12:00:00Z", ultimaMensagemPreview: "Prévia sintética", etapaNome: "Negociação" }], proximoCursor: null }
      : url.includes("/chat-interno/conversas") ? [{ id: "grupo-real", tipo: "GRUPO", participantes: "Grupo sintético", ultimaMensagem: "Reunião sintética", ultimaMensagemEm: "2026-10-14T13:00:00Z", naoLidas: 1 }]
      : url.includes("/etapas") ? [{ id: "etapa-real", nome: "Negociação" }] : snapshot()));
    renderizar(<ListaConversas selecionadoId={null} visaoAtual="TODOS" painelOperacionalPermitido chatInternoHabilitado
      onAbrirAtendimento={abrirInterno} onAbrirFilaOperacional={abrir} onVoltarPainel={voltar} />);
    fireEvent.click(await screen.findByRole("button", { name: "Abrir atendimento de Cliente Sintético" }));
    expect(abrir).toHaveBeenCalledWith("atendimento-real");
    expect(await screen.findByText("Grupo sintético")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Grupo sintético"));
    expect(abrirInterno).toHaveBeenCalledWith(expect.objectContaining({ tipo: "EQUIPE_INTERNA", conversaId: "grupo-real" }));
    fireEvent.click(screen.getByRole("button", { name: "Voltar ao painel de Atendimentos" }));
    expect(voltar).toHaveBeenCalledOnce();
    expect(screen.getByText("Prévia sintética")).toBeInTheDocument();
    expect(api.mock.calls.some(([url]) => url.includes("/inbox") || url.includes("/contagem"))).toBe(false);
    const busca = screen.getByPlaceholderText("Buscar cliente ou protocolo...");
    fireEvent.change(busca, { target: { value: "Cli" } });
    fireEvent.change(busca, { target: { value: "Cliente & Empresa" } });
    expect(screen.queryByText("Prévia sintética")).not.toBeInTheDocument();
    expect(api.mock.calls.some(([url]) => url.includes("busca=Cli"))).toBe(false);
    await waitFor(() => expect(api.mock.calls.filter(([url]) => url.includes("busca=Cliente+%26+Empresa"))).toHaveLength(2));
    expect(api.mock.calls.some(([url]) => url.includes("busca=Cli&"))).toBe(false);
  });
  it("com a flag atendimentos_finalizados_so_no_menu, Finalizados sai das abas do gestor e fica no menu", async () => {
    api.mockImplementation((url: string) => Promise.resolve(
      url.includes("/fila?") ? { itens: [], proximoCursor: null } : url.includes("/etapas") || url.includes("/chat-interno") ? [] : snapshot()));
    const { rerender, cache } = renderizar(<ListaConversas selecionadoId={null} visaoAtual="TODOS" painelOperacionalPermitido layoutV2
      onAbrirAtendimento={vi.fn()} onAbrirFilaOperacional={vi.fn()} />);
    expect(await screen.findByRole("tab", { name: /Finalizados/ })).toBeInTheDocument();

    rerender(<QueryClientProvider client={cache}><ListaConversas selecionadoId={null} visaoAtual="TODOS" painelOperacionalPermitido layoutV2
      finalizadosSoNoMenu onAbrirAtendimento={vi.fn()} onAbrirFilaOperacional={vi.fn()} /></QueryClientProvider>);
    expect(screen.queryByRole("tab", { name: /Finalizados/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("tab")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "Mais ações" }));
    expect(await screen.findByRole("menuitem", { name: /Finalizados/ })).toBeInTheDocument();
  });

  it("no V2 o título sai da tela e a Visão geral vira botão próprio ao lado do +", async () => {
    api.mockImplementation((url: string) => Promise.resolve(
      url.includes("/fila?") ? { itens: [], proximoCursor: null } : url.includes("/etapas") || url.includes("/chat-interno") ? [] : snapshot()));
    const voltar = vi.fn();
    renderizar(<ListaConversas selecionadoId={null} visaoAtual="TODOS" painelOperacionalPermitido layoutV2
      onAbrirAtendimento={vi.fn()} onAbrirFilaOperacional={vi.fn()} onVoltarPainel={voltar} onNovoContato={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Atendimentos" })).toHaveClass("sr-only");
    const botao = screen.getByRole("button", { name: "Voltar ao painel de Atendimentos" });
    expect(botao).toHaveAttribute("data-slot", "lista-visao-geral");
    expect(botao.nextElementSibling).toHaveAttribute("data-slot", "novo-atendimento");
    const menu = screen.getByRole("button", { name: "Mais ações" });
    expect(menu.parentElement).toHaveAttribute("data-slot", "lista-conversas-acoes");
    expect(menu.parentElement?.firstElementChild).toBe(menu);
    fireEvent.click(botao);
    expect(voltar).toHaveBeenCalledOnce();
  });

  it("ao clicar em Ativos, mantém clientes e internos; uma mensagem interna muda a ordem e o indicador sem F5", async () => {
    const abrirInterno = vi.fn();
    const abrirCliente = vi.fn();
    let resumo = { id: "direta-ativa", tipo: "DIRETA", participantes: "Conversa sintética", ultimaMensagem: "Mensagem interna anterior", ultimaMensagemEm: "2026-10-14T11:00:00Z", naoLidas: 0 };
    api.mockImplementation((url: string) => Promise.resolve(
      url.includes("/fila?") ? { itens: [{ atendimentoId: "atendimento-real", leadId: "lead-real", leadNome: "Cliente Sintético", leadFotoUrl: null,
        leadEmpresa: null, naoLidas: 0, atividadeEm: "2026-10-14T12:00:00Z", ultimaMensagemPreview: "Prévia sintética" }], proximoCursor: null }
      : url.includes("/chat-interno/conversas") ? [resumo]
      : url.includes("/etapas") ? [] : snapshot(),
    ));
    function ListaComRecortes() {
      const [visao, setVisao] = useState<VisaoAtendimento>("TODOS");
      const [filtro, setFiltro] = useState<FiltroOperacional | null>(null);
      return <ListaConversas selecionadoId={null} visaoAtual={visao} filtroOperacional={filtro} painelOperacionalPermitido chatInternoHabilitado layoutV2
        onVisaoAlterada={setVisao} onFiltroOperacionalAlterado={setFiltro} onAbrirAtendimento={abrirInterno} onAbrirFilaOperacional={abrirCliente} />;
    }
    const { cache } = renderizar(<ListaComRecortes />);

    expect(await screen.findByText("Mensagem interna anterior")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Ativos/ }));
    const cliente = await screen.findByRole("button", { name: "Abrir atendimento de Cliente Sintético" });
    const interno = await screen.findByRole("button", { name: /Conversa sintética/ });
    expect(screen.queryByRole("tab", { name: /Interno/ })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Ativos/, selected: true })).toHaveTextContent("4");
    expect(cliente.compareDocumentPosition(interno) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(interno).queryByText("2", { exact: true })).not.toBeInTheDocument();

    resumo = { ...resumo, ultimaMensagem: "Mensagem interna recente", ultimaMensagemEm: "2026-10-14T12:00:00.125Z", naoLidas: 2 };
    await act(async () => {
      const pedido = pedidoDaNotificacao({ tipo: "CHAT_INTERNO_MENSAGEM", dados: { conversaId: resumo.id,
        mensagemId: "mensagem-recebida", remetenteId: "outro-participante", tipo: "TEXTO",
        conteudo: resumo.ultimaMensagem, enviadoEm: resumo.ultimaMensagemEm } });
      atualizarPainelDeAtendimentos(cache, { ...pedido, atualizarContagem: false });
    });

    await screen.findByText("Mensagem interna recente");
    expect(interno.compareDocumentPosition(cliente) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(interno).getByText("2", { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Ativos/, selected: true })).toHaveTextContent("4");
    expect(screen.getAllByRole("button", { name: /Conversa sintética/ })).toHaveLength(1);
    fireEvent.click(interno);
    expect(abrirInterno).toHaveBeenCalledWith(expect.objectContaining({ tipo: "EQUIPE_INTERNA", conversaId: resumo.id }));
    fireEvent.click(cliente);
    expect(abrirCliente).toHaveBeenCalledWith("atendimento-real");

    fireEvent.click(screen.getByRole("tab", { name: /Pendentes/ }));
    expect(screen.queryByRole("button", { name: /Conversa sintética/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: /Ativos/ }));
    const internoAoVoltar = await screen.findByRole("button", { name: /Conversa sintética/ });
    expect(within(internoAoVoltar).getByText("2", { exact: true })).toBeInTheDocument();
  });

  it("os filtros de cliente do painel escondem o chat interno mesmo com o cartão já em cache", async () => {
    api.mockImplementation((url: string) => Promise.resolve(
      url.includes("/fila?") ? { itens: [], proximoCursor: null }
      : url.includes("/chat-interno/conversas") ? [{ id: "grupo", tipo: "GRUPO", participantes: "Grupo sintético", ultimaMensagem: "Reunião", ultimaMensagemEm: "2026-10-14T13:00:00Z", naoLidas: 1 }]
      : url.includes("/etapas") ? [{ id: "etapa-real", nome: "Negociação" }] : snapshot(),
    ));
    const criarLista = (filtro?: FiltroOperacional) => <ListaConversas selecionadoId={null} visaoAtual="ATIVOS" filtroOperacional={filtro}
      painelOperacionalPermitido chatInternoHabilitado layoutV2 onAbrirAtendimento={vi.fn()} />;
    const { cache, rerender } = renderizar(criarLista({ recorte: "ATIVOS" }));
    expect(await screen.findByRole("button", { name: /Grupo sintético/ })).toBeInTheDocument();

    for (const filtro of [{ recorte: "ATIVOS", atendenteId: "ana-sintetica" }, { recorte: "ATIVOS", sinal: "NOVAS" },
      { recorte: "ATIVOS", entrada: true }, { recorte: "PENDENTES" }] satisfies FiltroOperacional[]) {
      rerender(<QueryClientProvider client={cache}>{criarLista(filtro)}</QueryClientProvider>);
      expect(screen.queryByRole("button", { name: /Grupo sintético/ })).not.toBeInTheDocument();
    }

    rerender(<QueryClientProvider client={cache}>{criarLista({ recorte: "ATIVOS" })}</QueryClientProvider>);
    expect(await screen.findByRole("button", { name: /Grupo sintético/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Filtros da lista" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Etapa" }));
    const negociacao = await screen.findByRole("option", { name: "Negociação" });
    fireEvent.pointerMove(negociacao);
    fireEvent.pointerUp(negociacao);
    fireEvent.keyDown(negociacao, { key: "Enter" });
    await waitFor(() => expect(api.mock.calls.some(([url]) => url.includes("etapaId=etapa-real"))).toBe(true));
    expect(screen.queryByRole("button", { name: /Grupo sintético/ })).not.toBeInTheDocument();
  });

  it("a lista filtrada pelo próprio nome solicita participações na fila e na contagem, sem ampliar o filtro de terceiros", async () => {
    api.mockImplementation((url: string) => {
      const params = new URL(url, "http://localhost").searchParams;
      if (url.includes("/etapas")) return Promise.resolve([]);
      if (!url.includes("/fila?")) return Promise.resolve(snapshot());
      return Promise.resolve({ itens: params.get("incluirMinhasParticipacoes") === "true"
        ? [{ atendimentoId: "compartilhado", leadId: "lead", leadNome: "Cliente em colaboração",
          atendenteId: "ana-sintetica", atendenteNome: "Ana Sintética", naoLidas: 0 }]
        : [], proximoCursor: null });
    });
    const lista = (atendenteId: string) => <ListaConversas selecionadoId={null} visaoAtual="ATIVOS"
      filtroOperacional={{ recorte: "ATIVOS", atendenteId }} painelOperacionalPermitido layoutV2
      onAbrirAtendimento={vi.fn()} onAbrirFilaOperacional={vi.fn()} />;
    const { rerender, cache } = renderizar(lista("gestor-sintetico"));
    expect(await screen.findByRole("button", { name: "Abrir atendimento de Cliente em colaboração" })).toBeInTheDocument();
    expect(api.mock.calls.some(([url]) => url.includes("/painel-operacional?")
      && url.includes("atendenteId=gestor-sintetico") && url.includes("incluirMinhasParticipacoes=true"))).toBe(true);

    rerender(<QueryClientProvider client={cache}>{lista("ana-sintetica")}</QueryClientProvider>);
    await waitFor(() => expect(api.mock.calls.some(([url]) => url.includes("/fila?")
      && url.includes("atendenteId=ana-sintetica") && !url.includes("incluirMinhasParticipacoes"))).toBe(true));
    expect(screen.queryByRole("button", { name: "Abrir atendimento de Cliente em colaboração" })).not.toBeInTheDocument();
  });
  it("com a aba Interno habilitada, Pendentes pode abrir o recorte exclusivo e Ativos volta a mesclar as listas", async () => {
    const abrirInterno = vi.fn();
    let resumo = { id: "grupo", tipo: "GRUPO", participantes: "Grupo sintético", ultimaMensagem: "Reunião", ultimaMensagemEm: "2026-10-14T13:00:00Z", naoLidas: 3 };
    api.mockImplementation((url: string) => Promise.resolve(
      url.includes("/fila?") ? { itens: [{ atendimentoId: "atendimento-real", leadId: "lead-real", leadNome: "Cliente Sintético", leadFotoUrl: null,
        leadEmpresa: null, naoLidas: 0, atividadeEm: "2026-10-14T12:00:00Z" }], proximoCursor: null }
      : url.includes("/chat-interno/conversas") ? [resumo]
      : url.includes("/etapas") ? [] : snapshot(),
    ));
    function ListaComVisoes() {
      const [visao, setVisao] = useState<VisaoAtendimento>("PENDENTES");
      const [filtro, setFiltro] = useState<FiltroOperacional | null>(null);
      return <ListaConversas selecionadoId={null} visaoAtual={visao} filtroOperacional={filtro} painelOperacionalPermitido chatInternoHabilitado abaInternoHabilitada layoutV2
        onVisaoAlterada={setVisao} onFiltroOperacionalAlterado={setFiltro} onAbrirAtendimento={abrirInterno} />;
    }
    const { cache } = renderizar(<ListaComVisoes />);
    const cliente = { name: "Abrir atendimento de Cliente Sintético" };
    const grupo = { name: /Grupo sintético/ };
    expect(await screen.findByRole("button", cliente)).toBeInTheDocument();
    expect(screen.queryByRole("button", grupo)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /^Interno/ }));
    const interno = await screen.findByRole("button", grupo);
    expect(screen.getByRole("tab", { name: /^Interno/, selected: true })).toBeInTheDocument();
    expect(screen.queryByRole("button", cliente)).not.toBeInTheDocument();
    expect(within(interno).getByText("3", { exact: true })).toBeInTheDocument();

    resumo = { ...resumo, ultimaMensagem: "Nova mensagem no grupo", ultimaMensagemEm: "2026-10-14T14:00:00Z", naoLidas: 5 };
    await act(async () => {
      const pedido = pedidoDaNotificacao({ tipo: "CHAT_INTERNO_MENSAGEM", dados: { conversaId: resumo.id,
        mensagemId: "mensagem-do-grupo", remetenteId: "outro-participante", tipo: "TEXTO",
        conteudo: resumo.ultimaMensagem, enviadoEm: resumo.ultimaMensagemEm } });
      atualizarPainelDeAtendimentos(cache, { ...pedido, atualizarContagem: false });
    });
    expect(await within(interno).findByText("Nova mensagem no grupo")).toBeInTheDocument();
    expect(within(interno).getByText("5", { exact: true })).toBeInTheDocument();
    fireEvent.click(interno);
    expect(abrirInterno).toHaveBeenCalledWith(expect.objectContaining({ tipo: "EQUIPE_INTERNA", conversaId: "grupo" }));

    fireEvent.click(screen.getByRole("tab", { name: /^Ativos/ }));
    expect(await screen.findByRole("button", cliente)).toBeInTheDocument();
    expect(screen.getAllByRole("button", grupo)).toHaveLength(1);
    expect(within(screen.getByRole("button", grupo)).getByText("5", { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Ativos/, selected: true })).toHaveTextContent("4");
  });
  it("renderiza indicadores completos, sem somar Pendentes novamente ao total", async () => {
    renderizar(<PainelOperacional onFiltrar={vi.fn()} onAbrir={vi.fn()} />);
    await screen.findByRole("heading", { name: "Equipe" });
    expect(totalizarOperacional(snapshot().equipe)).toMatchObject({ emAberto: 6, ativos: 4, pendentes: 2, novasMensagens: 8 });
    expect(screen.getByRole("button", { name: /Potenciais.*2/ })).toBeInTheDocument();
    expect(screen.getByText("Fila de entrada")).toBeInTheDocument();
    expect(api.mock.calls.some(([url]) => url.includes("/fila?"))).toBe(false);
  });

  it("expande sob demanda e abre o UUID correto sem mutação", async () => {
    const abrir = vi.fn();
    renderizar(<PainelOperacional onFiltrar={vi.fn()} onAbrir={abrir} />);
    const expandir = await screen.findByRole("button", { name: "Expandir filas de Ana Sintética" });
    fireEvent.click(expandir);
    expect(await screen.findByRole("button", { name: "Abrir atendimento de Cliente Sintético" })).toBeInTheDocument();
    expect(api.mock.calls.filter(([url]) => url.includes("/fila?")).length).toBe(1);
    expect(api.mock.calls.find(([url]) => url.includes("/fila?"))?.[0]).toContain("atendenteId=ana-sintetica");
    fireEvent.click(screen.getByRole("button", { name: "Abrir atendimento de Cliente Sintético" }));
    expect(abrir).toHaveBeenCalledWith("atendimento-real");
    expect(api.mock.calls.every(([, opcoes]) => !opcoes?.method)).toBe(true);
  });

  it("número clicado e abrir todos usam o mesmo filtro sem IDs congelados", async () => {
    const filtrar = vi.fn();
    renderizar(<PainelOperacional onFiltrar={filtrar} onAbrir={vi.fn()} />);
    fireEvent.click(await screen.findByRole("button", { name: "Ana Sintética: Pendentes (2)" }));
    expect(filtrar).toHaveBeenLastCalledWith({ atendenteId: "ana-sintetica", recorte: "PENDENTES", sinal: "TODOS" }, "Ana Sintética");
    fireEvent.click(screen.getByRole("button", { name: "Expandir filas de Ana Sintética" }));
    const secao = await screen.findByRole("region", { name: "Ana Sintética" });
    fireEvent.click(within(secao).getByRole("button", { name: /^Pendentes \(/ }));
    fireEvent.click(within(secao).getByRole("button", { name: "Filtrar na lista" }));
    expect(filtrar).toHaveBeenLastCalledWith({ atendenteId: "ana-sintetica", recorte: "PENDENTES" }, "Ana Sintética");
    fireEvent.click(within(secao).getByRole("button", { name: /^Novas mensagens \(/ }));
    fireEvent.click(within(secao).getByRole("button", { name: "Filtrar na lista" }));
    expect(filtrar).toHaveBeenLastCalledWith({ atendenteId: "ana-sintetica", recorte: "EM_ABERTO", sinal: "NOVAS" }, "Ana Sintética");
  });

  it("busca é de atendente e presença ausente não é online", async () => {
    renderizar(<PainelOperacional onFiltrar={vi.fn()} onAbrir={vi.fn()} />);
    await screen.findByRole("heading", { name: "Equipe" });
    fireEvent.change(screen.getByRole("textbox", { name: "Pesquisar atendente…" }), { target: { value: "ninguém" } });
    expect(screen.getByText("Nenhum atendente com esses filtros")).toBeInTheDocument();
    expect(api.mock.calls).toHaveLength(1);
  });

  it("falha isolada mostra feedback e tenta novamente sem esconder a lista externa", async () => {
    api.mockRejectedValueOnce(new Error("falha sintética"));
    renderizar(<PainelOperacional onFiltrar={vi.fn()} onAbrir={vi.fn()} />);
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await screen.findByRole("heading", { name: "Equipe" });
    expect(api).toHaveBeenCalledTimes(2);
  });

  it("capacidade ausente ou erro de revalidação fecha antes de consultar dados", async () => {
    acesso.permitido = false;
    function Sonda() { const q = useSnapshotOperacional(true); return <div>{q.data ? "privilegiado" : "fechado"}</div>; }
    const tela = renderizar(<Sonda />);
    expect(screen.getByText("fechado")).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
    acesso.permitido = true;
    acesso.erro = true;
    tela.rerender(<QueryClientProvider client={tela.cache}><Sonda /></QueryClientProvider>);
    await waitFor(() => expect(screen.getByText("fechado")).toBeInTheDocument());
    expect(api).not.toHaveBeenCalled();
  });

  it("serializa apenas critérios reais e distingue fila de entrada de todos", () => {
    expect(parametrosOperacionais({ entrada: true, recorte: "NOVAS", busca: "Cliente & Empresa" }).toString()).toBe("entrada=true&recorte=NOVAS&busca=Cliente+%26+Empresa");
    expect(parametrosOperacionais({ entrada: false, atendenteId: undefined }).toString()).toBe("");
  });
});
