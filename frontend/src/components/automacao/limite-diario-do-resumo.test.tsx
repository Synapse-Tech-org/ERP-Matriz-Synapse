import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TextosSchema } from "@/lib/config/schema";
import { definirCapacidadesDeTeste } from "@/test/capacidades-de-teste";

import { PaginaAutomacao } from "./pagina-automacao";

const CHAVE = "resumo.limite_diario";
const ROTULO = "Limite diário do resumo";
const AJUDA = "O resumo e o preenchimento automático podem rodar, juntos ou separadamente, até o número de vezes "
  + "definido neste campo por dia, somando toda a instância. O limite renova à meia-noite, no horário de Brasília.";

const estado = vi.hoisted(() => ({ aba: "geral", papel: "GESTOR", comLimite: true, resumoAtivo: true, valor: "0" }));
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
    data: { resumo: { ativo: estado.resumoAtivo, gatilho: "AO_FINALIZAR", quantidadeMensagens: null }, preenchimentoAutomatico: true },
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

const abrirV2 = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <PaginaAutomacao visualV2 />
  </QueryClientProvider>,
);
const campo = () => screen.getByRole("spinbutton", { name: ROTULO });
const vemDepois = (antes: Element, depois: Element) =>
  Boolean(antes.compareDocumentPosition(depois) & Node.DOCUMENT_POSITION_FOLLOWING);
/** O V1 tem um "Salvar" por parâmetro; o primeiro depois do campo é o dele. */
const salvar = () => screen.getAllByRole("button", { name: t.salvar }).find((botao) => vemDepois(campo(), botao))!;

beforeEach(() => {
  gravar.mockReset().mockResolvedValue(undefined);
  Object.assign(estado, { aba: "geral", papel: "GESTOR", comLimite: true, resumoAtivo: true, valor: "0" });
});

describe("limite diário do resumo no layout V1", () => {
  it("aparece logo abaixo dos interruptores, com ajuda, unidade e faixa", () => {
    render(<PaginaAutomacao />);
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
    render(<PaginaAutomacao />);
    expect(salvar()).toBeDisabled();
    fireEvent.change(campo(), { target: { value: "300" } });
    fireEvent.click(salvar());
    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(1));
    expect(gravar.mock.calls[0][0]).toEqual({ chave: CHAVE, valor: "300" });
  });

  it("acompanha o valor que voltou do servidor", () => {
    const { rerender } = render(<PaginaAutomacao />);
    estado.valor = "450";
    rerender(<PaginaAutomacao />);
    expect(campo()).toHaveValue(450);
    expect(salvar()).toBeDisabled();
  });

  it.each([
    ["-1", "Use um valor entre 0 e 100000."],
    ["100001", "Use um valor entre 0 e 100000."],
    ["1.5", t.v2.comum.erroNumero],
    ["", t.v2.comum.valorObrigatorio],
  ])("recusa %j sem enviar", (invalido, mensagem) => {
    render(<PaginaAutomacao />);
    fireEvent.change(campo(), { target: { value: invalido } });
    expect(campo()).toHaveAttribute("aria-invalid", "true");
    expect(campo()).toHaveAccessibleDescription(expect.stringContaining(mensagem));
    expect(salvar()).toBeDisabled();
    fireEvent.click(salvar());
    expect(gravar).not.toHaveBeenCalled();
  });

  it("sem permissão de edição, fica somente leitura", () => {
    definirCapacidadesDeTeste({ negadas: ["automacao.editar_parametros"] });
    render(<PaginaAutomacao />);
    expect(campo()).toBeDisabled();
    expect(screen.queryByRole("button", { name: t.salvar })).not.toBeInTheDocument();
  });

  it("não inventa o campo quando a instância ainda não tem a chave", () => {
    estado.comLimite = false;
    render(<PaginaAutomacao />);
    expect(screen.queryByRole("spinbutton", { name: ROTULO })).not.toBeInTheDocument();
  });
});

describe("limite diário do resumo no layout V2", () => {
  const cartao = (titulo: string) => screen.getByRole("heading", { name: new RegExp(titulo) }).closest("section")!;
  const interruptor = (regra: "resumo" | "preenchimento") =>
    screen.getByRole("switch", { name: new RegExp(t.v2.regras.itens[regra].acao) });
  const abrir = () => {
    estado.aba = "personalidade";
    abrirV2();
  };

  it("fica no cartão Regras, abaixo do resumo e do preenchimento, com ajuda e unidade", () => {
    abrir();
    expect(cartao(t.v2.regras.titulo)).toContainElement(campo());
    expect(vemDepois(interruptor("resumo"), campo())).toBe(true);
    expect(vemDepois(interruptor("preenchimento"), campo())).toBe(true);
    expect(campo()).toHaveValue(0);
    expect(campo()).toHaveAttribute("min", "0");
    expect(campo()).toHaveAttribute("max", "100000");
    expect(campo()).toHaveAccessibleDescription(`${AJUDA} 0 = sem limite.`);
    expect(screen.getByText("por dia")).toBeInTheDocument();
  });

  it("não se repete em Parâmetros avançados", () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(t.v2.parametros.titulo) }));
    expect(screen.getAllByRole("spinbutton", { name: ROTULO })).toHaveLength(1);
    expect(cartao(t.v2.parametros.titulo)).not.toContainElement(campo());
  });

  it("salva pela barra da aba", async () => {
    abrir();
    fireEvent.change(campo(), { target: { value: "300" } });
    expect(gravar).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: t.v2.comum.salvar }));
    await waitFor(() => expect(gravar).toHaveBeenCalledWith({ chave: CHAVE, valor: "300" }));
    expect(gravar).toHaveBeenCalledTimes(1);
  });

  it.each(["-1", "100001", "1.5", ""])("recusa %j sem enviar", (invalido) => {
    abrir();
    fireEvent.change(campo(), { target: { value: invalido } });
    expect(campo()).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: t.v2.comum.salvar })).toBeDisabled();
    expect(gravar).not.toHaveBeenCalled();
  });

  it("com o resumo desligado, atenua a linha e continua editável", () => {
    estado.resumoAtivo = false;
    abrir();
    expect(campo().closest("li")).toHaveAttribute("data-ligada", "false");
    expect(campo()).toBeEnabled();
  });

  it("sem permissão de edição, fica somente leitura", () => {
    definirCapacidadesDeTeste({ negadas: ["automacao.editar_parametros"] });
    abrir();
    expect(campo()).toBeDisabled();
  });

  it("não inventa o campo quando a instância ainda não tem a chave", () => {
    estado.comLimite = false;
    abrir();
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
    abrirV2();
    expect(screen.getByRole("heading", { level: 1, name: "Avançado" })).toBeInTheDocument();
    expect(screen.queryByText(CHAVE)).not.toBeInTheDocument();
  });
});
