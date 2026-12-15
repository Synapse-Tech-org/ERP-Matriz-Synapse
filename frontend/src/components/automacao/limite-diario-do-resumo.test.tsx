import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TextosSchema } from "@/lib/config/schema";
import { definirCapacidadesDeTeste } from "@/test/capacidades-de-teste";

import { PaginaAutomacao } from "./pagina-automacao";

const CHAVE = "resumo.limite_diario";
const ROTULO = "Limite diário do resumo";
const AJUDA = "O resumo e o preenchimento automático podem rodar, juntos ou separadamente, até o número de vezes "
  + "definido neste campo por dia, somando toda a instância. O limite renova à meia-noite, no horário de Brasília.";

const estado = vi.hoisted(() => ({ aba: "geral", papel: "GESTOR", comLimite: true, valor: "0" }));
const gravar = vi.hoisted(() => vi.fn());

vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => textos }));
vi.mock("@/lib/auth/auth-store", () => ({ useAuthStore: (seletor: (s: unknown) => unknown) => seletor({ papel: estado.papel }) }));
vi.mock("@/components/shell/cabecalho-lista-v2", () => ({ CabecalhoListaV2: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(`aba=${estado.aba}`),
}));
vi.mock("@/lib/equipe/use-equipe", () => ({
  useEquipe: () => ({ data: [], isLoading: false, isError: false, refetch: vi.fn() }),
  useAtualizarDisponibilidadeParaIa: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@/lib/automacao/use-automacao", async (importarOriginal) => ({
  ...(await importarOriginal<typeof import("@/lib/automacao/use-automacao")>()),
  useConfiguracaoAutomacao: () => ({ data: parametros(), isLoading: false, isError: false, refetch: vi.fn() }),
  useAtualizarParametroAutomacao: () => ({ mutate: gravar, mutateAsync: gravar, isPending: false, isError: false }),
  useTelemetriaAutomacao: () => ({ data: undefined, isLoading: false, isError: false, refetch: vi.fn() }),
  useRecursosIa: () => ({
    data: { resumo: { ativo: true, gatilho: "AO_FINALIZAR", quantidadeMensagens: null }, preenchimentoAutomatico: true },
    isLoading: false, isError: false, refetch: vi.fn(),
  }),
  useAtualizarResumoIa: () => ({ mutate: vi.fn(), isPending: false }),
}));

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(process.cwd(), "../backend/crm-app/src/main/resources/textos.json"), "utf8")));
const t = textos.automacao;

/** Limite em primeiro de propósito: a posição na tela não pode depender da ordem da API. */
function parametros() {
  const atualizadoEm = "2026-01-01T00:00:00Z";
  const limite = { chave: CHAVE, valor: estado.valor, unidade: "execucoes", tipo: "INT", valorMin: 0, valorMax: 100000,
    descricao: "Descrição gravada no banco", atualizadoEm };
  return [
    ...(estado.comLimite ? [limite] : []),
    { chave: "ia.resumo.intervalo_horas", valor: "24", unidade: "horas", tipo: "INT", valorMin: 1, valorMax: 720, descricao: "Intervalo.", atualizadoEm },
    { chave: "ia.preenchimento_automatico", valor: "true", unidade: null, tipo: "BOOLEAN", valorMin: null, valorMax: null, descricao: "Preenchimento.", atualizadoEm },
  ];
}

const campo = () => screen.getByRole("spinbutton", { name: ROTULO });
const vemDepois = (antes: Element, depois: Element) =>
  Boolean(antes.compareDocumentPosition(depois) & Node.DOCUMENT_POSITION_FOLLOWING);
/** O V1 tem um "Salvar" por parâmetro; o primeiro depois do campo é o dele. */
const salvar = () => screen.getAllByRole("button", { name: t.salvar }).find((botao) => vemDepois(campo(), botao))!;

beforeEach(() => {
  gravar.mockReset().mockResolvedValue(undefined);
  Object.assign(estado, { aba: "geral", papel: "GESTOR", comLimite: true, valor: "0" });
});

describe.each([["V1", false], ["V2", true]])("limite diário do resumo no layout %s", (_, visualV2) => {
  it("aparece logo abaixo dos interruptores, com ajuda, unidade e faixa", () => {
    render(<PaginaAutomacao visualV2={visualV2} />);
    const limite = campo();
    expect(limite).toHaveValue(0);
    expect(limite).toHaveAttribute("min", "0");
    expect(limite).toHaveAttribute("max", "100000");
    expect(limite).toHaveAccessibleDescription(expect.stringContaining(`${AJUDA} 0 = sem limite.`));
    expect(screen.getByText("por dia")).toBeInTheDocument();
    expect(screen.queryByText("execucoes")).not.toBeInTheDocument();
    expect(vemDepois(screen.getByRole("switch", { name: t.recursosIa.resumo }), limite)).toBe(true);
    expect(vemDepois(screen.getByRole("switch", { name: t.recursosIa.preenchimento }), limite)).toBe(true);
  });

  it("salva pela mesma rota dos outros parâmetros", async () => {
    render(<PaginaAutomacao visualV2={visualV2} />);
    expect(salvar()).toBeDisabled();
    fireEvent.change(campo(), { target: { value: "300" } });
    fireEvent.click(salvar());
    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(1));
    expect(gravar.mock.calls[0][0]).toEqual({ chave: CHAVE, valor: "300" });
  });

  it("acompanha o valor que voltou do servidor", () => {
    const { rerender } = render(<PaginaAutomacao visualV2={visualV2} />);
    estado.valor = "450";
    rerender(<PaginaAutomacao visualV2={visualV2} />);
    expect(campo()).toHaveValue(450);
    expect(salvar()).toBeDisabled();
  });

  it.each([
    ["-1", "Use um valor entre 0 e 100000."],
    ["100001", "Use um valor entre 0 e 100000."],
    ["1.5", t.v2.comum.erroNumero],
    ["", t.v2.comum.valorObrigatorio],
  ])("recusa %j sem enviar", (invalido, mensagem) => {
    render(<PaginaAutomacao visualV2={visualV2} />);
    fireEvent.change(campo(), { target: { value: invalido } });
    expect(campo()).toHaveAttribute("aria-invalid", "true");
    expect(campo()).toHaveAccessibleDescription(expect.stringContaining(mensagem));
    expect(salvar()).toBeDisabled();
    fireEvent.click(salvar());
    expect(gravar).not.toHaveBeenCalled();
  });

  it("sem permissão de edição, fica somente leitura", () => {
    definirCapacidadesDeTeste({ negadas: ["automacao.editar_parametros"] });
    render(<PaginaAutomacao visualV2={visualV2} />);
    expect(campo()).toBeDisabled();
    expect(screen.queryByRole("button", { name: t.salvar })).not.toBeInTheDocument();
  });

  it("não inventa o campo quando a instância ainda não tem a chave", () => {
    estado.comLimite = false;
    render(<PaginaAutomacao visualV2={visualV2} />);
    expect(screen.queryByRole("spinbutton", { name: ROTULO })).not.toBeInTheDocument();
  });
});

describe("limite diário fora dos parâmetros avançados", () => {
  it("não se repete na lista do layout V1", () => {
    render(<PaginaAutomacao />);
    expect(screen.getByText("ia.resumo.intervalo_horas")).toBeInTheDocument();
    expect(screen.queryByText(CHAVE)).not.toBeInTheDocument();
    expect(screen.queryByText("Descrição gravada no banco")).not.toBeInTheDocument();
  });

  it("não aparece na aba Avançado do layout V2", () => {
    Object.assign(estado, { aba: "avancado", papel: "ADMINISTRADOR" });
    render(<PaginaAutomacao visualV2 />);
    expect(screen.getByRole("heading", { level: 1, name: "Avançado" })).toBeInTheDocument();
    expect(screen.queryByText(CHAVE)).not.toBeInTheDocument();
  });
});
