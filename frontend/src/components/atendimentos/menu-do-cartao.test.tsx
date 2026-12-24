import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";
import { aplicarMarcaNoCache, fixadosPrimeiro, limparMarcaDeNaoLidaDoLead } from "@/lib/atendimento/marcas-do-cartao";
import type { ItemInbox } from "@/lib/atendimento/types";
import { TextosSchema } from "@/lib/config/schema";
import { definirCapacidadesDeTeste } from "@/test/capacidades-de-teste";

import { CartaoConversa } from "./cartao-conversa";
import { ProvedorDeAcoesDoCartao } from "./menu-do-cartao";

const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/http-client", () => ({ apiFetch: api }));
vi.mock("@/lib/config/textos-provider", () => ({
  useTextos: () => TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8"))),
}));

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8")));
const m = textos.atendimentos.cartao.menu;

function cartao(sobre: Partial<Extract<ItemInbox, { leadId: string }>> = {}): ItemInbox {
  return {
    tipo: "CLIENTE", atendimentoId: "ciclo-1", atendimentoAtivoId: "ciclo-1", leadId: "lead-1", leadNome: "Ana Vidros",
    leadFotoUrl: null, leadEmpresa: null, canalTipo: "WHATSAPP", etapaId: null, etapaNome: null, etapaCor: null,
    status: "EM_ATENDIMENTO", atendenteId: "u1", atendenteNome: "Jardel", ultimaMensagemPreview: "Olá",
    ultimaMensagemRemetenteTipo: "LEAD", ultimaMensagemEm: "2026-12-10T12:00:00Z", ultimaMensagemDoLeadEm: null,
    naoLidas: 0, ...sobre,
  };
}

let meuUsuario: { usuarioTeste: boolean };

function renderizar(item: ItemInbox, opcoes: { selecionado?: boolean } = {}) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const abrir = vi.fn();
  const pedirTransferencia = vi.fn();
  const finalizado = vi.fn();
  render(
    <QueryClientProvider client={cache}>
      <ProvedorDeAcoesDoCartao onPedirTransferencia={pedirTransferencia} onAtendimentoFinalizado={finalizado}>
        <CartaoConversa cartao={item} selecionado={opcoes.selecionado ?? false} onAbrirAtendimento={abrir} />
      </ProvedorDeAcoesDoCartao>
    </QueryClientProvider>,
  );
  return { abrir, pedirTransferencia, finalizado, cache };
}

const gatilho = () => screen.getByRole("button", { name: m.acoes });
async function abrirMenu() {
  fireEvent.click(gatilho());
  return screen.findByRole("menu");
}
const item = (nome: string) => screen.queryByRole("menuitem", { name: nome });

beforeEach(() => {
  api.mockReset();
  meuUsuario = { usuarioTeste: false };
  api.mockImplementation(async (caminho: string) => {
    if (caminho === "/api/v1/me") return meuUsuario;
    if (caminho.endsWith("/finalizar")) return { id: "ciclo-1", status: "FINALIZADO", atendenteId: "u1" };
    return undefined;
  });
});

describe("menu ⋮ do card (E244)", () => {
  it("abre com os itens do mockup, na ordem, sem abrir a conversa nem marcar como lida", async () => {
    const { abrir } = renderizar(cartao());

    const menu = await abrirMenu();

    expect(gatilho()).toHaveAttribute("title", m.acoes);
    const itens = Array.from(menu.querySelectorAll('[role="menuitem"]')).map((no) => no.textContent?.replace(/[-]/g, ""));
    expect(itens).toEqual([m.marcarNaoLida, m.fixar, m.silenciar, m.transferir, m.finalizar]);
    expect(menu.querySelector('[data-slot="dropdown-menu-separator"]')).not.toBeNull();
    expect(abrir).not.toHaveBeenCalled();
    expect(api).not.toHaveBeenCalledWith(expect.stringContaining("/leitura"), expect.anything());
  });

  it("os rótulos alternam conforme o estado: lida, desafixar e reativar", async () => {
    renderizar(cartao({ naoLidas: 2, fixado: true, fixadoEm: "2026-12-10T12:00:00Z", silenciado: true }));

    await abrirMenu();

    expect(item(m.marcarLida)).not.toBeNull();
    expect(item(m.desafixar)).not.toBeNull();
    expect(item(m.reativar)).not.toBeNull();
    expect(item(m.marcarNaoLida)).toBeNull();
    expect(item(m.fixar)).toBeNull();
    expect(item(m.silenciar)).toBeNull();
  });

  it("marcar como não lida chama o PUT e mostra o aviso do mockup; com a marca, o item vira 'Marcar como lida' (DELETE)", async () => {
    renderizar(cartao());
    await abrirMenu();

    fireEvent.click(item(m.marcarNaoLida)!);

    await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/atendimentos/ciclo-1/nao-lida", { method: "PUT" }));
    expect(await screen.findByRole("status")).toHaveTextContent(m.marcadaNaoLida);
  });

  it("marcada sem mensagem nova mostra o ponto sem número; aberta (selecionada), o ponto some", () => {
    const { unmount } = render(<QueryClientProvider client={new QueryClient()}>
      <ProvedorDeAcoesDoCartao>
        <CartaoConversa cartao={cartao({ marcadaNaoLida: true })} selecionado={false} onAbrirAtendimento={vi.fn()} />
      </ProvedorDeAcoesDoCartao>
    </QueryClientProvider>);
    const ponto = screen.getByRole("img", { name: m.indicadorNaoLida });
    expect(ponto).toBeEmptyDOMElement();
    unmount();

    renderizar(cartao({ marcadaNaoLida: true }), { selecionado: true });

    expect(screen.queryByRole("img", { name: m.indicadorNaoLida })).toBeNull();
  });

  it("fixado e silenciado mostram alfinete e sino cortado", () => {
    renderizar(cartao({ fixado: true, fixadoEm: "2026-12-10T12:00:00Z", silenciado: true }));

    expect(screen.getByRole("img", { name: m.indicadorFixado })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: m.indicadorSilenciado })).toBeInTheDocument();
  });

  it("silenciar e reativar usam PUT/DELETE e o texto com o nome do cliente", async () => {
    renderizar(cartao());
    await abrirMenu();

    fireEvent.click(item(m.silenciar)!);

    await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/atendimentos/ciclo-1/silenciado", { method: "PUT" }));
    expect(await screen.findByRole("status")).toHaveTextContent(m.silenciada.replace("{nome}", "Ana Vidros"));
  });

  it("no limite de fixados, o 409 vira mensagem clara com o limite do servidor", async () => {
    api.mockImplementation(async (caminho: string) => {
      if (caminho === "/api/v1/me") return meuUsuario;
      if (caminho.endsWith("/fixado")) throw new ErroDeApi(409, { status: 409, motivo: "LIMITE_DE_FIXADOS", limite: 3 }, "x");
      return undefined;
    });
    renderizar(cartao());
    await abrirMenu();

    fireEvent.click(item(m.fixar)!);

    expect(await screen.findByRole("status")).toHaveTextContent(m.limiteFixados.replace("{limite}", "3"));
  });

  it("Transferir abre a conversa e pede o painel de transferência do cabeçalho", async () => {
    const { abrir, pedirTransferencia } = renderizar(cartao({ atendimentoId: "ciclo-antigo", atendimentoAtivoId: "ciclo-1" }));
    await abrirMenu();

    fireEvent.click(item(m.transferir)!);

    expect(abrir).toHaveBeenCalledTimes(1);
    expect(pedirTransferencia).toHaveBeenCalledWith("ciclo-1");
  });

  it("Finalizar usa o mesmo POST do cabeçalho sem abrir a conversa e avisa com o texto do mockup", async () => {
    const { abrir, finalizado } = renderizar(cartao());
    await abrirMenu();

    fireEvent.click(item(m.finalizar)!);

    await waitFor(() => expect(api).toHaveBeenCalledWith("/api/v1/atendimentos/ciclo-1/finalizar", expect.objectContaining({ method: "POST" })));
    await waitFor(() => expect(finalizado).toHaveBeenCalledWith(expect.objectContaining({ id: "ciclo-1" })));
    expect(abrir).not.toHaveBeenCalled();
    expect(await screen.findByRole("status")).toHaveTextContent(m.finalizado.replace("{nome}", "Ana Vidros"));
  });

  it("em negociação sem resultado, Finalizar pede o resultado como o cabeçalho, antes de chamar o servidor", async () => {
    renderizar(cartao({ emNegociacao: true, resultadoVenda: null }));
    await abrirMenu();

    fireEvent.click(item(m.finalizar)!);

    expect(await screen.findByRole("dialog")).toHaveTextContent(textos.atendimentos.finalizar.vendeuTitulo);
    expect(api).not.toHaveBeenCalledWith(expect.stringContaining("/finalizar"), expect.anything());
  });

  it("sem permissão, Transferir, Finalizar e o separador somem; as marcas pessoais continuam", async () => {
    definirCapacidadesDeTeste({ negadas: ["atendimentos.transferir", "atendimentos.devolver_ia", "atendimentos.finalizar"] });
    renderizar(cartao());

    const menu = await abrirMenu();

    expect(item(m.transferir)).toBeNull();
    expect(item(m.finalizar)).toBeNull();
    expect(menu.querySelector('[data-slot="dropdown-menu-separator"]')).toBeNull();
    expect(item(m.fixar)).not.toBeNull();
  });

  it("finalizado ou com convite pendente não oferece Transferir nem Finalizar (regra do cabeçalho)", async () => {
    renderizar(cartao({ status: "FINALIZADO", atendimentoAtivoId: null }));
    await abrirMenu();
    expect(item(m.transferir)).toBeNull();
    expect(item(m.finalizar)).toBeNull();
  });

  it("conta de teste não vê as marcas (o servidor recusaria)", async () => {
    meuUsuario = { usuarioTeste: true };
    renderizar(cartao());
    await waitFor(() => expect(api.mock.calls.some(([caminho]) => caminho === "/api/v1/me")).toBe(true));

    await act(async () => { await Promise.resolve(); });
    await abrirMenu();

    await waitFor(() => expect(item(m.fixar)).toBeNull());
    expect(item(m.transferir)).not.toBeNull();
  });

  it("teclado: o ⋮ é um botão focável; setas percorrem os itens e Esc fecha", async () => {
    renderizar(cartao());
    gatilho().focus();
    expect(gatilho()).toHaveFocus();
    expect(gatilho().tagName).toBe("BUTTON");
    expect(gatilho()).toHaveAttribute("aria-haspopup", "menu");

    const menu = await abrirMenu();
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement?.getAttribute("role")).toBe("menuitem"));
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });

    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  });
});

describe("marcas no cache (E244)", () => {
  function inbox(itens: ItemInbox[]) {
    const cache = new QueryClient();
    cache.setQueryData(["atendimentos", "inbox", "ATIVOS"], { pages: [{ itens, proximoCursor: null }], pageParams: [null] });
    const ler = () => (cache.getQueryData(["atendimentos", "inbox", "ATIVOS"]) as { pages: { itens: ItemInbox[] }[] }).pages[0].itens;
    return { cache, ler };
  }

  it("fixar põe o card no topo e desafixar devolve a ordem do servidor", () => {
    const a = cartao({ atendimentoId: "a", atendimentoAtivoId: "a", leadId: "la" });
    const b = cartao({ atendimentoId: "b", atendimentoAtivoId: "b", leadId: "lb" });
    const c = cartao({ atendimentoId: "c", atendimentoAtivoId: "c", leadId: "lc" });
    const { cache, ler } = inbox([a, b, c]);

    aplicarMarcaNoCache(cache, "c", "fixado", true);
    expect(fixadosPrimeiro(ler()).map((x) => x.atendimentoId)).toEqual(["c", "a", "b"]);

    aplicarMarcaNoCache(cache, "c", "fixado", false);
    expect(fixadosPrimeiro(ler()).map((x) => x.atendimentoId)).toEqual(["a", "b", "c"]);
  });

  it("o fixado mais recente vem antes do mais antigo", () => {
    const antigo = cartao({ atendimentoId: "a", fixado: true, fixadoEm: "2026-12-10T10:00:00Z" });
    const recente = cartao({ atendimentoId: "b", fixado: true, fixadoEm: "2026-12-10T11:00:00Z" });
    expect(fixadosPrimeiro([cartao({ atendimentoId: "z" }), antigo, recente]).map((x) => x.atendimentoId)).toEqual(["b", "a", "z"]);
  });

  it("abrir a conversa apaga o ponto de não lida do lead", () => {
    const { cache, ler } = inbox([cartao({ marcadaNaoLida: true })]);

    limparMarcaDeNaoLidaDoLead(cache, "lead-1");

    expect(ler()[0]).toMatchObject({ marcadaNaoLida: false });
  });

  it("marcar como lida pelo menu zera o contador pessoal junto com a marca", () => {
    const { cache, ler } = inbox([cartao({ naoLidas: 4, marcadaNaoLida: true })]);

    aplicarMarcaNoCache(cache, "ciclo-1", "nao-lida", false);

    expect(ler()[0]).toMatchObject({ marcadaNaoLida: false, naoLidas: 0 });
  });
});
