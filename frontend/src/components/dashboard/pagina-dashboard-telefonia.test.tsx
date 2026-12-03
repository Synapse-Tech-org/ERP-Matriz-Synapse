import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TextosSchema } from "@/lib/config/schema";
import { TextosProvider } from "@/lib/config/textos-provider";
import { somarCanais, taxaDeAtendimento } from "@/lib/telefonia/calculos";
import { criarFonteDeDemonstracao } from "@/lib/telefonia/demonstracao";
import { formatarNumero, formatarPercentual } from "@/lib/telefonia/formatacao";
import { periodoDoDashboard } from "@/lib/telefonia/periodo-do-dashboard";

/*
 * PR 4 do E236 (§7): cards "Ligações de clientes" e "Ligações atendidas" no Dashboard, atrás da
 * flag `telefonia`, pela mesma porta da tela Telefonia. Textos reais do textos.json.
 */

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(
  dirname(fileURLToPath(import.meta.url)), "../../../../backend/crm-app/src/main/resources/textos.json",
), "utf8")));
const t = textos.telefonia.dashboard;

const estado = vi.hoisted(() => ({ flags: [] as string[] }));

vi.mock("next/font/google", () => ({ Geist: () => ({ variable: "fonte-v2-de-teste" }) }));
vi.mock("@/lib/gestao/use-gestao", () => ({ useMinhasPermissoes: () => ({ data: undefined }) }));
vi.mock("@/lib/navegacao/tela-estreita", () => ({ useTelaEstreita: () => false }));
vi.mock("@/lib/config/use-funcionalidades", () => ({
  useFuncionalidadesHabilitadas: () => ({ isPending: false, isError: false, data: estado.flags, refetch: () => undefined }),
}));

const HOJE = new Date();
const PERIODO = { ano: HOJE.getFullYear(), meses: [HOJE.getMonth() + 1], inicio: null, fim: null };

vi.mock("@/lib/dashboard/use-dashboard", () => ({
  useVisaoGeralDashboard: () => ({
    isLoading: false, isError: false, dataUpdatedAt: 0, refetch: vi.fn(),
    data: {
      periodo: PERIODO,
      atendimentos: { noPeriodo: 12, acumulado: 40, comparativo: null },
      novosLeads: { noPeriodo: 30, comparativo: null },
      tempoMedioAtendimento: { segundos: 5400, comparativo: null },
      avaliacaoMedia: { media: 4.5, escalaMaxima: 10, quantidade: 8, distribuicao: { otimo: 2, bom: 3, ruim: 3 }, comparativo: null },
      resolucaoPorIa: { percentual: 75, resolvidosSemTransferencia: 9, atendimentosFinalizados: 12, comparativo: null },
      vendasFechadas: { noPeriodo: 3, acumulado: 9, comparativo: null },
      taxaConversao: { percentual: 50, vendas: 3, leadsRecebidos: 6, comparativo: null },
      statusAoVivo: { emIa: 6, emAtendimento: 4, leadsNovosHoje: 2, vendasHoje: 1, atendentesOnline: { online: 5, total: 8 } },
      funil: [],
      leadsPerdidos: 0,
      horarioDePico: [],
      rankingDeVendas: { atendentes: [], semResponsavel: 0 },
      rankingDeAvaliacoes: { atendentes: [] },
      equipeDesempenho: [],
      seriesMensais: [],
    },
  }),
}));

import { PaginaDashboard } from "./pagina-dashboard";

function montar() {
  const cliente = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={cliente}>
      <TextosProvider textos={textos}>
        <PaginaDashboard />
      </TextosProvider>
    </QueryClientProvider>,
  );
}

const chavesDosKpis = () =>
  Array.from(document.querySelectorAll<HTMLElement>("[data-dashboard-kpi]")).map((card) => card.dataset.dashboardKpi);

describe("Dashboard › cards de ligações", () => {
  beforeEach(() => {
    estado.flags = ["dashboard_layout_v2"];
  });

  it("sem a flag `telefonia`, nenhum card novo e a mesma ordem de sempre", () => {
    montar();
    expect(chavesDosKpis()).not.toContain("ligacoesClientes");
    expect(chavesDosKpis()).not.toContain("ligacoesAtendidas");
    expect(screen.queryByText(t.ligacoes)).not.toBeInTheDocument();
    expect(screen.queryByText(t.demonstracao)).not.toBeInTheDocument();
  });

  it("com a flag, os dois cards entram depois da duração média e antes de vendas", async () => {
    estado.flags = ["dashboard_layout_v2", "telefonia"];
    montar();
    const chaves = chavesDosKpis();
    const posicao = (chave: string) => chaves.indexOf(chave);
    expect(posicao("ligacoesClientes")).toBe(posicao("tempoMedioSegundos") + 1);
    expect(posicao("ligacoesAtendidas")).toBe(posicao("ligacoesClientes") + 1);
    expect(posicao("vendasFechadas")).toBe(posicao("ligacoesAtendidas") + 1);

    // Mesmos números que a porta de demonstração devolve para o período do filtro.
    const periodo = periodoDoDashboard(PERIODO, new Date())!;
    const painel = await criarFonteDeDemonstracao().obterPainel(periodo, new Date());
    const total = somarCanais(painel.metricas.fixo, painel.metricas.whatsapp);
    await waitFor(() => expect(screen.getByTestId("kpi-ligacoesClientes")).toHaveTextContent(formatarNumero(total.recebidas)));
    expect(screen.getByTestId("kpi-ligacoesAtendidas"))
      .toHaveTextContent(formatarPercentual(taxaDeAtendimento(total), textos.telefonia.formatos));

    for (const chave of ["ligacoesClientes", "ligacoesAtendidas"]) {
      const card = document.querySelector<HTMLElement>(`[data-dashboard-kpi="${chave}"]`)!;
      expect(within(card).getByText(t.novo)).toBeInTheDocument();
      expect(within(card).getByText(t.demonstracao)).toBeInTheDocument();
    }
    expect(screen.getByText(t.ligacoesApoio)).toBeInTheDocument();
    expect(screen.getByText(t.atendidasApoio)).toBeInTheDocument();
  });

  it("no layout antigo (sem dashboard_layout_v2), os cards não entram mesmo com a flag", () => {
    estado.flags = ["telefonia"];
    montar();
    expect(chavesDosKpis()).not.toContain("ligacoesClientes");
  });
});
