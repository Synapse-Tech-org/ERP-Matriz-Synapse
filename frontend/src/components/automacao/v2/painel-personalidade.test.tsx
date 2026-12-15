import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ParametroAutomacao } from "@/lib/automacao/types";
import { TEXTOS_AUTOMACAO_V2_PADRAO as t } from "@/lib/config/textos-automacao-v2.padrao";

const gravar = vi.hoisted(() => vi.fn());
const gravarResumo = vi.hoisted(() => vi.fn());
const recursos = vi.hoisted(() => ({ data: undefined as unknown }));

vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => ({ automacao: { erro: "Erro", v2: t } }) }));
vi.mock("@/lib/auth/auth-store", () => ({ useAuthStore: (seletor: (s: unknown) => unknown) => seletor({ papel: "GESTOR" }) }));
vi.mock("@/lib/automacao/use-automacao", () => ({
  useAtualizarParametroAutomacao: () => ({ mutate: gravar, mutateAsync: gravar, isPending: false, isError: false }),
  useAtualizarResumoIa: () => ({ mutate: gravarResumo, isPending: false, isError: false }),
  useRecursosIa: () => ({ data: recursos.data, isError: false, refetch: vi.fn() }),
}));

import { ProvedorDaAutomacaoV2 } from "./contexto";
import { PainelPersonalidade } from "./painel-personalidade";

const parametro = (chave: string, valor: string, tipo = "TEXT", extra = {}) =>
  ({ chave, valor, tipo, unidade: null, valorMin: null, valorMax: null, descricao: "", atualizadoEm: "2026-01-01T00:00:00Z", ...extra }) as ParametroAutomacao;

const PERFIL = [
  parametro("ia.perfil.nome", ""), parametro("ia.perfil.tom", "Próximo"),
  parametro("ia.perfil.tamanho", ""), parametro("ia.perfil.instrucoes", "Seja gentil."),
];
const REGRAS = [
  parametro("ia.saudacao.habilitada", "true", "BOOLEAN"),
  parametro("ia.comportamento.informar_precos_da_base", "false", "BOOLEAN"),
  parametro("ia.transferir_apos_mensagens", "8", "INT", { valorMin: 1, valorMax: 50 }),
];

const abrirAba = vi.fn();
const abrir = (parametros: ParametroAutomacao[], podeEditar = true) => render(
  <ProvedorDaAutomacaoV2>
    <PainelPersonalidade parametros={parametros} podeEditar={podeEditar} onAbrirAba={abrirAba} />
  </ProvedorDaAutomacaoV2>,
);
const salvar = () => fireEvent.click(screen.getByRole("button", { name: t.comum.salvar }));

beforeEach(() => {
  gravar.mockReset().mockResolvedValue(undefined);
  gravarResumo.mockReset();
  abrirAba.mockReset();
  recursos.data = { resumo: { ativo: true, gatilho: "AMBOS", quantidadeMensagens: 20 }, preenchimentoAutomatico: false };
});

describe("cartão Personalidade", () => {
  it("grava nome, tom e instruções pelas chaves do perfil, com os acentos exatos", async () => {
    abrir(PERFIL);
    fireEvent.change(screen.getByLabelText(t.personalidade.nome), { target: { value: "Vitória" } });
    fireEvent.click(screen.getByRole("radio", { name: "Médias" }));
    salvar();
    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(2));
    expect(gravar).toHaveBeenCalledWith({ chave: "ia.perfil.nome", valor: "Vitória" });
    expect(gravar).toHaveBeenCalledWith({ chave: "ia.perfil.tamanho", valor: "Médias" });
    expect(await screen.findByText(t.comum.alteracoesSalvas)).toBeInTheDocument();
  });

  it("limpar o tom volta a valer o painel da automação", async () => {
    abrir(PERFIL);
    expect(screen.getByText(t.personalidade.vazio)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.personalidade.limparCampo.replace("{campo}", t.personalidade.tom) }));
    salvar();
    await waitFor(() => expect(gravar).toHaveBeenCalledWith({ chave: "ia.perfil.tom", valor: "" }));
  });

  it("conta os caracteres e leva à base de conhecimento", () => {
    abrir(PERFIL);
    expect(screen.getByText("12 / 4.000")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.personalidade.base }));
    expect(abrirAba).toHaveBeenCalledWith("conhecimento");
  });

  it("descartar devolve o que estava gravado", () => {
    abrir(PERFIL);
    const campo = screen.getByLabelText(t.personalidade.instrucoes);
    fireEvent.change(campo, { target: { value: "Outra coisa" } });
    fireEvent.click(screen.getByRole("button", { name: t.comum.descartar }));
    expect(campo).toHaveValue("Seja gentil.");
    expect(gravar).not.toHaveBeenCalled();
  });

  it("CRM sem as chaves mostra o cartão desativado, com aviso", () => {
    abrir(REGRAS);
    expect(screen.getByLabelText(t.personalidade.nome)).toBeDisabled();
    expect(screen.getByRole("radio", { name: "Formal" })).toBeDisabled();
    expect(screen.getByText(t.personalidade.semChaves)).toBeInTheDocument();
  });
});

describe("cartão Regras de comportamento", () => {
  it("só lista regra com chave de verdade e conta as ativas", () => {
    abrir(REGRAS);
    expect(screen.getAllByRole("switch")).toHaveLength(3);
    expect(screen.getByText("2 de 3 ativas")).toBeInTheDocument();
    expect(screen.queryByText(t.regras.itens.apresentacao.acao)).not.toBeInTheDocument();
  });

  it("o interruptor grava na hora; o resumo usa a rota dele", () => {
    abrir(REGRAS);
    fireEvent.click(screen.getByRole("switch", { name: new RegExp(t.regras.itens.precos.acao) }));
    expect(gravar).toHaveBeenCalledWith({ chave: "ia.comportamento.informar_precos_da_base", valor: "true" }, expect.anything());
    fireEvent.click(screen.getByRole("switch", { name: new RegExp(t.regras.itens.resumo.acao) }));
    expect(gravarResumo).toHaveBeenCalledWith({ ativo: false, gatilho: "AMBOS", quantidadeMensagens: 20 }, expect.anything());
  });

  it("a quantidade para transferir respeita a faixa", () => {
    abrir(REGRAS);
    fireEvent.change(screen.getByRole("spinbutton", { name: new RegExp(t.regras.itens.transferirApos.acao) }), { target: { value: "99" } });
    expect(screen.getByRole("button", { name: t.comum.salvar })).toBeDisabled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});

describe("cartão Parâmetros avançados", () => {
  it("abre recolhido e mostra faixa e valor", () => {
    abrir([parametro("ia.resumo.intervalo_horas", "12", "INT", { valorMin: 1, valorMax: 168 })]);
    const botao = screen.getByRole("button", { name: new RegExp(t.parametros.titulo) });
    expect(botao).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(botao);
    expect(screen.getByLabelText(t.chaves["ia.resumo.intervalo_horas"].rotulo)).toHaveValue(12);
    expect(screen.getByText("1 a 168")).toBeInTheDocument();
  });

  it("sem permissão, nada é editável", () => {
    abrir([...PERFIL, ...REGRAS], false);
    expect(screen.getByLabelText(t.personalidade.nome)).toBeDisabled();
    for (const interruptor of screen.getAllByRole("switch")) expect(interruptor).toHaveAttribute("data-disabled");
  });
});
