import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ListaDeLeadsMobile } from "@/components/agenda/lista-de-leads-mobile";
import type { LeadDaAgenda } from "@/lib/agenda/types";
import { TextosProvider } from "@/lib/config/textos-provider";
import { useJanelaDeLigacao, type ChamadaNaJanela } from "@/lib/telefonia/janela-de-ligacao";
import type { ModoDeGravacao } from "@/lib/telefonia/tipos";
import { useAberturaDeLigacao } from "@/lib/telefonia/use-telefonia";
import { definirCapacidadesDeTeste } from "@/test/capacidades-de-teste";
import { textosReais } from "@/test/textos-reais";

import { BotaoLigarContato } from "./botao-ligar-contato";
import { ProvedorDeLigacao } from "./provedor-de-ligacao";
import { TelaChamada } from "./tela-chamada";

vi.mock("@/lib/config/use-funcionalidades", () => ({
  useFuncionalidadesHabilitadas: () => ({ isPending: false, isError: false, data: ["telefonia"], refetch: () => undefined }),
}));

const LEAD: LeadDaAgenda = {
  id: "lead-1",
  nome: "Marina Costa",
  telefone: "(61) 99876-1234",
  empresa: "Clínica Aurora",
  localizacao: null,
  status: "EM_ATENDIMENTO",
  etapaAtendimentoId: null,
  atendenteResponsavelId: null,
  numAtendimentos: 1,
  numMensagens: 3,
  criadoEm: "2026-11-01T10:00:00Z",
  ultimaInteracaoEm: null,
  tags: [],
};

vi.mock("@/lib/agenda/use-agenda", () => ({
  useLeadsDaAgenda: () => ({
    isPending: false,
    isError: false,
    data: { leads: [LEAD], pagina: 0, temMais: false },
    refetch: () => undefined,
  }),
}));

const t = textosReais.telefonia.janela;
const ESPERA_DA_JANELA = { timeout: 5_000 };

function Providers({ children }: { children: ReactNode }) {
  return <TextosProvider textos={textosReais}>{children}</TextosProvider>;
}

/** Simula uma rota: a página tem o próprio composer e um botão que abre a janela. */
function Rota({ nome }: { nome: string }) {
  const abrir = useAberturaDeLigacao();
  return (
    <section aria-label={nome}>
      <textarea aria-label="composer" />
      <button type="button" onClick={() => abrir?.()}>abrir janela</button>
    </section>
  );
}

function montarShell(rota: ReactNode, ligada = true) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const arvore = (filho: ReactNode) => (
    <QueryClientProvider client={queryClient}>
      <Providers>
        <ProvedorDeLigacao ligada={ligada}>{filho}</ProvedorDeLigacao>
      </Providers>
    </QueryClientProvider>
  );
  const resultado = render(arvore(rota));
  return { ...resultado, trocarRota: (nova: ReactNode) => resultado.rerender(arvore(nova)) };
}

async function abrirJanelaPronta() {
  fireEvent.click(screen.getByRole("button", { name: "abrir janela" }));
  const janela = await screen.findByRole("dialog", { name: t.rotulo }, ESPERA_DA_JANELA);
  await within(janela).findByRole("searchbox", { name: t.busca.clientes }, ESPERA_DA_JANELA);
  return janela;
}

async function ligarParaOLead(janela: HTMLElement) {
  fireEvent.click(await within(janela).findByRole("button", { name: /Marina Costa/, pressed: false }));
  fireEvent.click(within(janela).getByRole("button", { name: "Ligar para Marina Costa" }));
  await within(janela).findByText(t.chamada.chamando);
}

beforeEach(() => {
  // Estes testes são da demonstração: sem telefonia.ligar. O modo real (E239) fica em janela-modo-real.test.tsx.
  definirCapacidadesDeTeste({ negadas: ["telefonia.ligar"] });
  useJanelaDeLigacao.setState(useJanelaDeLigacao.getInitialState(), true);
});

describe("flag telefonia desligada", () => {
  it("não publica a abertura, não monta a janela e a Agenda fica idêntica", () => {
    const listaDaAgenda = (
      <ListaDeLeadsMobile leads={[LEAD]} etapas={[]} equipe={[]} textos={textosReais.agenda} onAbrirFicha={() => undefined} />
    );
    const semProvedor = render(<Providers>{listaDaAgenda}</Providers>);
    const htmlSemProvedor = semProvedor.container.innerHTML;
    semProvedor.unmount();

    const { container } = montarShell(
      <>
        <Rota nome="Agenda" />
        <BotaoLigarContato contato={LEAD} comTexto />
        <div data-testid="agenda">{listaDaAgenda}</div>
      </>,
      false,
    );
    fireEvent.click(screen.getByRole("button", { name: "abrir janela" }));
    act(() => useJanelaDeLigacao.getState().abrir());
    expect(screen.queryByRole("dialog", { name: t.rotulo })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ligar para Marina Costa/ })).not.toBeInTheDocument();
    expect(container.querySelector("[data-testid='agenda']")?.innerHTML).toBe(htmlSemProvedor);
  });
});

describe("janela de ligação", () => {
  it("clicar na linha só seleciona; o botão grande liga", async () => {
    montarShell(<Rota nome="Atendimentos" />);
    const janela = await abrirJanelaPronta();
    expect(within(janela).getByText(t.escolha)).toBeInTheDocument();

    const linha = await within(janela).findByRole("button", { name: /Marina Costa/, pressed: false });
    fireEvent.click(linha);
    expect(linha).toHaveAttribute("aria-pressed", "true");
    expect(within(janela).queryByText(t.chamada.chamando)).not.toBeInTheDocument();

    fireEvent.click(within(janela).getByRole("button", { name: "Ligar para Marina Costa" }));
    expect(await within(janela).findByText(t.chamada.chamando)).toBeInTheDocument();
  });

  it("Enter na busca liga o número fora da agenda", async () => {
    montarShell(<Rota nome="Atendimentos" />);
    const janela = await abrirJanelaPronta();
    const busca = within(janela).getByRole("searchbox", { name: t.busca.clientes });
    fireEvent.change(busca, { target: { value: "(61) 3033-4000" } });
    expect(within(janela).getByText(t.foraDaAgenda)).toBeInTheDocument();
    fireEvent.keyDown(busca, { key: "Enter" });
    expect(await within(janela).findByText(t.chamada.chamando)).toBeInTheDocument();
  });

  it("teclado físico só com a janela em foco: o composer da página não aciona a janela", async () => {
    montarShell(<Rota nome="Atendimentos" />);
    const janela = await abrirJanelaPronta();
    const busca = within(janela).getByRole("searchbox", { name: t.busca.clientes });

    fireEvent.keyDown(screen.getByRole("textbox", { name: "composer" }), { key: "5" });
    fireEvent.keyDown(document.body, { key: "7" });
    expect(busca).toHaveValue("");

    const abaRecentes = within(janela).getByRole("tab", { name: t.abas.recentes });
    fireEvent.keyDown(abaRecentes, { key: "6" });
    fireEvent.keyDown(abaRecentes, { key: "1" });
    expect(busca).toHaveValue("61");
    fireEvent.keyDown(abaRecentes, { key: "Backspace" });
    expect(busca).toHaveValue("6");
  });

  it("minimiza numa barra e restaura", async () => {
    montarShell(<Rota nome="Atendimentos" />);
    const janela = await abrirJanelaPronta();
    await ligarParaOLead(janela);
    fireEvent.click(within(janela).getByRole("button", { name: t.minimizar }));

    const restaurar = within(janela).getByRole("button", { name: "Abrir a ligação com Marina Costa" });
    expect(within(janela).queryByRole("button", { name: t.minimizar })).not.toBeInTheDocument();
    fireEvent.click(restaurar);
    expect(within(janela).getByRole("button", { name: t.minimizar })).toBeInTheDocument();
  });

  it("a ligação sobrevive à troca de rota", async () => {
    const { trocarRota } = montarShell(<Rota nome="Atendimentos" />);
    const janela = await abrirJanelaPronta();
    await ligarParaOLead(janela);

    trocarRota(<Rota nome="Agenda" />);
    expect(screen.getByRole("region", { name: "Agenda" })).toBeInTheDocument();
    const mesmaJanela = screen.getByRole("dialog", { name: t.rotulo });
    expect(within(mesmaJanela).getByText(t.chamada.chamando)).toBeInTheDocument();
    expect(useJanelaDeLigacao.getState().chamada?.alvo.nome).toBe("Marina Costa");
  });

  it("no fim não pergunta o resultado; Concluir na demonstração avisa que nada foi salvo", async () => {
    montarShell(<Rota nome="Atendimentos" />);
    const janela = await abrirJanelaPronta();
    await ligarParaOLead(janela);
    fireEvent.click(within(janela).getByRole("button", { name: t.chamada.desligar }));

    expect(within(janela).getByText(t.fim.naoAtendeu)).toBeInTheDocument();
    expect(within(janela).getByText(t.fim.demonstracao)).toBeInTheDocument();
    expect(within(janela).getByRole("button", { name: t.fim.ligarDeNovo })).toBeInTheDocument();
    fireEvent.click(within(janela).getByRole("button", { name: t.fim.concluir }));
    expect(within(janela).getByText(t.fim.avisoConcluir)).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: t.rotulo })).toBeInTheDocument();
  });
});

describe("botão Gravar pelo modo da Gestão", () => {
  const chamada = (gravando: boolean): ChamadaNaJanela => ({
    alvo: { nome: "Marina Costa", numero: "(61) 99876-1234", canal: "fixo", ramal: null, ehLead: true },
    fase: "conectada",
    conectadaEm: Date.now(),
    mudo: false,
    espera: false,
    gravando,
    painel: null,
    dtmf: "",
    modoDeTransferencia: "direta",
  });
  const renderizar = (modo: ModoDeGravacao, gravando: boolean) => render(
    <Providers>
      <TelaChamada chamada={chamada(gravando)} segundos={12} modoDeGravacao={modo} equipe={[]} meuRamal="10" />
    </Providers>,
  );

  it("livre: começa gravando e pode parar", () => {
    renderizar("livre", true);
    const gravar = screen.getByRole("button", { name: t.chamada.gravar });
    expect(gravar).toHaveAttribute("aria-pressed", "true");
    expect(gravar).toBeEnabled();
    expect(screen.getByText(t.chamada.gravando)).toBeInTheDocument();
  });

  it("manual: começa sem gravar e pode ligar", () => {
    renderizar("manual", false);
    const gravar = screen.getByRole("button", { name: t.chamada.gravar });
    expect(gravar).toHaveAttribute("aria-pressed", "false");
    expect(gravar).toBeEnabled();
    expect(screen.queryByText(t.chamada.gravando)).not.toBeInTheDocument();
  });

  it("obrigatória: sempre gravando, sem desligar", () => {
    renderizar("obrigatoria", false);
    const gravar = screen.getByRole("button", { name: t.chamada.gravarObrigatoria });
    expect(gravar).toHaveAttribute("aria-pressed", "true");
    expect(gravar).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText(t.chamada.gravando)).toBeInTheDocument();
  });

  it("desligada: não grava e o botão fica desabilitado", () => {
    renderizar("desligada", true);
    expect(screen.getByRole("button", { name: t.chamada.gravarDesligada })).toBeDisabled();
    expect(screen.queryByText(t.chamada.gravando)).not.toBeInTheDocument();
  });
});
