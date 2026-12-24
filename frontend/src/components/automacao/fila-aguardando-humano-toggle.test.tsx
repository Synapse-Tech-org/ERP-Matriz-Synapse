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
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams("aba=distribuicao") }));
vi.mock("@/lib/equipe/use-equipe", () => ({
  useEquipe: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useAtualizarDisponibilidadeParaIa: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/automacao/use-automacao", () => ({
  useConfiguracaoAutomacao: () => ({ data: parametros.data, isLoading: false, isError: false, refetch: vi.fn() }),
  useAtualizarParametroAutomacao: () => ({ mutate: atualizarParametro, isPending: false, isError: false }),
  useRegrasFollowUp: () => ({ data: undefined }),
  useTelemetriaAutomacao: () => ({ data: undefined, isLoading: false, isError: false, refetch: vi.fn() }),
}));

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8")));
const t = textos.automacao.v2.chaves["ia.distribuicao.fila_aguardando_humano"];
const CHAVE = "ia.distribuicao.fila_aguardando_humano";

beforeEach(() => {
  atualizarParametro.mockReset();
  parametros.data = [{ chave: CHAVE, valor: "false", unidade: null, tipo: "BOOLEAN", valorMin: null, valorMax: null,
    descricao: "Descricao do parametro", atualizadoEm: "2026-01-01T00:00:00Z" }];
});

describe("toggle Fila aguardando atendente", () => {
  it("fica em Distribuição, desligado, com a linha de ajuda", () => {
    render(<PaginaAutomacao visualV2 />);

    expect(screen.getByText(t.ajuda)).toBeInTheDocument();
    // Um lugar só, com o rótulo em português e sem o nome técnico da chave.
    expect(screen.getAllByRole("switch", { name: t.rotulo })).toHaveLength(1);
    expect(screen.getByRole("switch", { name: t.rotulo })).not.toBeChecked();
    expect(screen.queryByText(CHAVE)).not.toBeInTheDocument();
  });

  it("grava na hora, com o mesmo valor do editor antigo", () => {
    render(<PaginaAutomacao visualV2 />);

    fireEvent.click(screen.getByRole("switch", { name: t.rotulo }));

    expect(atualizarParametro).toHaveBeenCalledWith({ chave: CHAVE, valor: "true" }, expect.anything());
  });
});
