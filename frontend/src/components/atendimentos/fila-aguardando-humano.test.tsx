import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TextosSchema } from "@/lib/config/schema";
import type { FiltroOperacional } from "@/lib/atendimento/painel-operacional";
import type { CartaoAtendimento } from "@/lib/atendimento/types";

import { CartaoConversa } from "./cartao-conversa";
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
const selo = (minutos: number) => textos.atendimentos.cartao.aguardandoHumano.replace("{minutos}", String(minutos));
const haMinutos = (minutos: number) => new Date(Date.now() - minutos * 60_000).toISOString();
const removerFiltro = textos.painelOperacional.remover.replace("{filtro}", j.aguardandoHumano);

const cartao: CartaoAtendimento = {
  atendimentoId: "at-fila", leadId: "lead-fila", leadNome: "Cliente na Fila", leadFotoUrl: null, leadEmpresa: null,
  canalTipo: "WHATSAPP", etapaId: null, etapaNome: null, etapaCor: null, status: "EM_IA", atendenteId: null,
  atendenteNome: null, ultimaMensagemPreview: "oi", ultimaMensagemRemetenteTipo: "LEAD",
  ultimaMensagemEm: "2026-08-26T12:00:00Z", ultimaMensagemDoLeadEm: null, naoLidas: 0,
};

type Respostas = { inbox?: unknown; fila?: unknown };

function responder({ inbox, fila }: Respostas) {
  api.mockImplementation((url: string) => Promise.resolve(
    url.includes("/atendimentos/inbox?") ? inbox
    : url.includes("/fila?") ? fila
    : url.includes("/painel-operacional?") ? undefined
    : url.includes("/contagem") ? {}
    : []));
}

function renderizar({ painel = false, filtro, aoFiltrar = vi.fn() }: {
  painel?: boolean; filtro?: FiltroOperacional; aoFiltrar?: (f: FiltroOperacional | null) => void;
} = {}) {
  const cache = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cache}>
      <ListaConversas selecionadoId={null} visaoAtual="TODOS" layoutV2 painelOperacionalPermitido={painel}
        filtroOperacional={filtro} onFiltroOperacionalAlterado={aoFiltrar} onAbrirAtendimento={vi.fn()} />
    </QueryClientProvider>,
  );
}

async function abrirJanelaDeFiltros() {
  fireEvent.click(screen.getByRole("button", { name: textos.atendimentos.lista.filtros }));
  return screen.findByRole("dialog", { name: j.titulo });
}

const urlsDaInbox = () => api.mock.calls.map(([url]) => String(url)).filter((url) => url.includes("/atendimentos/inbox?"));

beforeEach(() => {
  api.mockReset();
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
});

describe("selo Aguardando atendente", () => {
  const agora = new Date("2026-08-26T12:12:30Z");
  const renderizarCartao = (dados: CartaoAtendimento) =>
    render(<CartaoConversa cartao={dados} agora={agora} selecionado={false} onAbrirAtendimento={vi.fn()} />);

  it("mostra há quantos minutos o atendimento com a IA espera", () => {
    renderizarCartao({ ...cartao, aguardandoHumanoDesde: "2026-08-26T12:00:00Z" });
    expect(screen.getByText(selo(12))).toBeInTheDocument();
  });

  it.each([
    ["fora da fila", cartao],
    ["já com atendente", { ...cartao, status: "EM_ATENDIMENTO" as const, aguardandoHumanoDesde: "2026-08-26T12:00:00Z" }],
  ])("não aparece %s", (_caso, dados) => {
    renderizarCartao(dados);
    expect(screen.queryByText(/Aguardando atendente/)).not.toBeInTheDocument();
  });
});

describe("filtro Aguardando atendente na lista comum", () => {
  it("com a fila ligada filtra no servidor e sai pelo selo do filtro", async () => {
    responder({ inbox: { itens: [{ ...cartao, aguardandoHumanoDesde: haMinutos(5) }], proximoCursor: null, filaAguardandoHumano: true } });
    renderizar();
    expect(await screen.findByText(selo(5))).toBeInTheDocument();
    expect(urlsDaInbox().some((url) => url.includes("aguardandoHumano"))).toBe(false);

    const janela = await abrirJanelaDeFiltros();
    fireEvent.click(within(janela).getByRole("button", { name: new RegExp(j.aguardandoHumano) }));

    await waitFor(() => expect(urlsDaInbox().some((url) => url.includes("aguardandoHumano=true"))).toBe(true));
    fireEvent.click(await screen.findByRole("button", { name: removerFiltro }));
    expect(screen.queryByRole("button", { name: removerFiltro })).not.toBeInTheDocument();
  });

  it("com a fila desligada a janela não ganha a opção", async () => {
    responder({ inbox: { itens: [cartao], proximoCursor: null } });
    renderizar();
    expect(await screen.findByText(cartao.leadNome)).toBeInTheDocument();

    const janela = await abrirJanelaDeFiltros();

    expect(within(janela).queryByRole("button", { name: new RegExp(j.aguardandoHumano) })).not.toBeInTheDocument();
    expect(screen.queryByText(/Aguardando atendente/)).not.toBeInTheDocument();
  });
});

describe("filtro Aguardando atendente com o painel operacional", () => {
  const conversa = {
    atendimentoId: "at-fila", leadId: "lead-fila", leadNome: "Cliente na Fila", leadFotoUrl: null, leadEmpresa: null,
    status: "EM_IA", atendenteId: null, atendenteNome: null, naoLidas: 0, atividadeEm: "2026-08-26T12:00:00Z",
    esperaDesde: null,
  };

  it("marca o cartão da fila e pede o sinal ao escolher na janela", async () => {
    const aoFiltrar = vi.fn();
    responder({ fila: { itens: [{ ...conversa, aguardandoHumanoDesde: haMinutos(7) }], proximoCursor: null, filaAguardandoHumano: true } });
    renderizar({ painel: true, aoFiltrar });
    expect(await screen.findByText(selo(7))).toBeInTheDocument();

    const janela = await abrirJanelaDeFiltros();
    fireEvent.click(within(janela).getByRole("button", { name: new RegExp(j.aguardandoHumano) }));

    expect(aoFiltrar).toHaveBeenCalledWith(
      expect.objectContaining({ recorte: "EM_ABERTO", sinal: "AGUARDANDO_HUMANO" }), undefined);
  });

  it("nomeia o filtro ativo e o remove", async () => {
    const aoFiltrar = vi.fn();
    responder({ fila: { itens: [], proximoCursor: null, filaAguardandoHumano: true } });
    renderizar({ painel: true, filtro: { recorte: "EM_ABERTO", sinal: "AGUARDANDO_HUMANO" }, aoFiltrar });

    fireEvent.click(await screen.findByRole("button", { name: removerFiltro }));

    expect(aoFiltrar).toHaveBeenCalledWith(expect.objectContaining({ sinal: "TODOS" }));
  });
});
