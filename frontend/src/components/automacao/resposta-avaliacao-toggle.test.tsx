import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TextosSchema } from "@/lib/config/schema";

import { PaginaAutomacao } from "./pagina-automacao";

const atualizarParametro = vi.fn();
const parametros = vi.hoisted(() => ({ data: [] as unknown[] }));

vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8"))) }));
vi.mock("@/lib/auth/auth-store", () => ({ useAuthStore: (seletor: (s: unknown) => unknown) => seletor({ papel: "GESTOR" }) }));
vi.mock("@/components/shell/cabecalho-lista-v2", () => ({ CabecalhoListaV2: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("./descricoes-das-etapas", () => ({ DescricoesDasEtapas: () => null }));
vi.mock("@/lib/equipe/use-equipe", () => ({
  useEquipe: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useAtualizarDisponibilidadeParaIa: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/automacao/use-automacao", () => ({
  useConfiguracaoAutomacao: () => ({ data: parametros.data, isLoading: false, isError: false, refetch: vi.fn() }),
  useAtualizarParametroAutomacao: () => ({ mutate: atualizarParametro, isPending: false, isError: false }),
  useTelemetriaAutomacao: () => ({ data: undefined, isLoading: false, isError: false, refetch: vi.fn() }),
  useRecursosIa: () => ({ data: undefined, isLoading: true, isError: false, refetch: vi.fn() }),
  useAtualizarResumoIa: () => ({ mutate: vi.fn(), isPending: false }),
}));

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8")));
const t = textos.automacao.respostaDeAvaliacao;
const CHAVE = "atendimento.resposta_avaliacao_no_finalizado";
const DESCRICAO = "Resposta de avaliacao no finalizado (descricao do parametro)";

beforeEach(() => {
  atualizarParametro.mockReset();
  parametros.data = [{ chave: CHAVE, valor: "false", unidade: null, tipo: "BOOLEAN", valorMin: null, valorMax: null,
    descricao: DESCRICAO, atualizadoEm: "2026-01-01T00:00:00Z" }];
});

describe("toggle Resposta de avaliação no atendimento encerrado", () => {
  it("aparece nas regras de comportamento, desligado, com a linha de ajuda", () => {
    render(<PaginaAutomacao visualV2 />);

    expect(screen.getByText(t.titulo)).toBeInTheDocument();
    expect(screen.getByText(t.ajuda)).toBeInTheDocument();
    // Um lugar só: a chave não se repete nos parâmetros avançados.
    expect(screen.getAllByRole("switch", { name: DESCRICAO })).toHaveLength(1);
    expect(screen.getByRole("switch", { name: DESCRICAO })).not.toBeChecked();
  });

  it("liga a chave pelo mesmo salvar das outras regras", () => {
    render(<PaginaAutomacao visualV2 />);

    fireEvent.click(screen.getByRole("switch", { name: DESCRICAO }));
    fireEvent.click(screen.getByRole("button", { name: textos.automacao.salvar }));

    expect(atualizarParametro).toHaveBeenCalledWith({ chave: CHAVE, valor: "true" });
  });

  it("não aparece quando o backend não tem a chave", () => {
    parametros.data = [];
    render(<PaginaAutomacao visualV2 />);

    expect(screen.queryByText(t.titulo)).not.toBeInTheDocument();
  });
});
