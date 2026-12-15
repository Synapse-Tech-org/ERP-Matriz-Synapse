import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ParametroAutomacao } from "@/lib/automacao/types";
import { TEXTOS_AUTOMACAO_V2_PADRAO as t } from "@/lib/config/textos-automacao-v2.padrao";

const gravar = vi.hoisted(() => vi.fn());

vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => ({ automacao: { v2: t } }) }));
vi.mock("@/lib/auth/auth-store", () => ({ useAuthStore: (seletor: (s: unknown) => unknown) => seletor({ papel: "GESTOR" }) }));
vi.mock("../atendentes-disponiveis", () => ({ AtendentesDisponiveis: () => null }));
vi.mock("@/lib/automacao/use-automacao", () => ({
  useAtualizarParametroAutomacao: () => ({ mutate: gravar, mutateAsync: gravar, isPending: false, isError: false }),
}));

import { ProvedorDaAutomacaoV2 } from "./contexto";
import { PainelDistribuicao } from "./painel-distribuicao";

const textos = t.distribuicao;
const parametro = (chave: string, valor: string): ParametroAutomacao =>
  ({ chave, valor, tipo: valor === "true" || valor === "false" ? "BOOLEAN" : "TEXT", unidade: null, valorMin: null, valorMax: null, descricao: "", atualizadoEm: "2026-01-01T00:00:00Z" }) as ParametroAutomacao;

const BASE = {
  "transferencia.por_lista": "true",
  "ia.distribuicao.por_botoes": "true",
  "ia.distribuicao.lista.so_disponiveis": "true",
  "ia.distribuicao.lista.atendente_indisponivel": "ESCOLHA",
  "ia.distribuicao.sequencial": "true",
  "ia.distribuicao.por_setor": "false",
  "ia.distribuicao.fila_aguardando_humano": "false",
};

function abrir(mudancas: Record<string, string | undefined> = {}, podeEditar = true) {
  const parametros = Object.entries({ ...BASE, ...mudancas })
    .flatMap(([chave, valor]) => (valor === undefined ? [] : [parametro(chave, valor)]));
  return render(
    <ProvedorDaAutomacaoV2>
      <PainelDistribuicao parametros={parametros} podeEditar={podeEditar} onAbrirAba={vi.fn()} />
    </ProvedorDaAutomacaoV2>,
  );
}

const titulo = (name: string) => screen.queryByRole("heading", { name });

beforeEach(() => {
  gravar.mockReset().mockResolvedValue(undefined);
});

describe("forma de triagem", () => {
  it("na lista, mostra só o que vale para a lista", () => {
    abrir();
    expect(screen.getByRole("radio", { name: new RegExp(textos.lista) })).toBeChecked();
    expect(titulo(textos.opcoesTitulo)).toBeInTheDocument();
    expect(titulo(t.grupos.escolha.titulo)).not.toBeInTheDocument();
    expect(titulo(t.grupos.semAtendente.titulo)).not.toBeInTheDocument();
  });

  it("no rodízio, mostra só o que vale para o rodízio", () => {
    abrir({ "transferencia.por_lista": "false", "ia.distribuicao.lista.so_disponiveis": "false" });
    expect(titulo(t.grupos.escolha.titulo)).toBeInTheDocument();
    expect(titulo(t.grupos.semAtendente.titulo)).toBeInTheDocument();
    expect(titulo(textos.opcoesTitulo)).not.toBeInTheDocument();
    expect(titulo(textos.indisponivelTitulo)).not.toBeInTheDocument();
  });

  it("quem manda é a chave que a automação lê; a antiga só vale se ela faltar", () => {
    const { unmount } = abrir({ "transferencia.por_lista": "false", "ia.distribuicao.por_botoes": "true" });
    expect(screen.getByRole("radio", { name: new RegExp(textos.rodizio) })).toBeChecked();
    unmount();
    abrir({ "transferencia.por_lista": undefined, "ia.distribuicao.por_botoes": "true" });
    expect(screen.getByRole("radio", { name: new RegExp(textos.lista) })).toBeChecked();
  });

  it("escolher grava as duas chaves, na ordem, e mais nenhuma", async () => {
    abrir();
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(textos.rodizio) }));
    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(2));
    expect(gravar.mock.calls.map(([dados]) => dados)).toEqual([
      { chave: "transferencia.por_lista", valor: "false" },
      { chave: "ia.distribuicao.por_botoes", valor: "false" },
    ]);
  });

  it("se a segunda gravação falha, devolve a primeira ao valor de antes e mostra o erro", async () => {
    gravar.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("falhou"));
    abrir();
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(textos.rodizio) }));
    expect((await screen.findAllByText(t.comum.erroSalvar)).length).toBeGreaterThan(0);
    await waitFor(() => expect(gravar).toHaveBeenLastCalledWith({ chave: "transferencia.por_lista", valor: "true" }));
    expect(screen.getByRole("radio", { name: new RegExp(textos.lista) })).toBeChecked();
  });

  it("se a primeira falha, nem tenta a segunda", async () => {
    gravar.mockRejectedValueOnce(new Error("falhou"));
    abrir();
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(textos.rodizio) }));
    await screen.findAllByText(t.comum.erroSalvar);
    expect(gravar).toHaveBeenCalledTimes(1);
  });

  it("avisa que a triagem por setor vem antes da lista, só quando está ligada", () => {
    const { unmount } = abrir();
    expect(screen.queryByText(textos.setorAntes)).not.toBeInTheDocument();
    unmount();
    abrir({ "ia.distribuicao.por_setor": "true" });
    fireEvent.click(screen.getByRole("switch", { name: textos.setorAntes }));
    expect(gravar).toHaveBeenCalledWith({ chave: "ia.distribuicao.por_setor", valor: "false" }, expect.anything());
  });
});

describe("opções da lista", () => {
  const REGRA = "ia.distribuicao.lista.atendente_indisponivel";

  it("a regra do indisponível só aparece com “só disponíveis” desligado", () => {
    const { unmount } = abrir();
    expect(titulo(textos.indisponivelTitulo)).not.toBeInTheDocument();
    unmount();
    abrir({ "ia.distribuicao.lista.so_disponiveis": "false" });
    expect(titulo(textos.indisponivelTitulo)).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: new RegExp(textos.indisponivel.ESCOLHA.titulo) })).toBeChecked();
  });

  it.each(["OBRIGATORIO", "NAO_OBRIGATORIO"] as const)("grava %s", (valor) => {
    abrir({ "ia.distribuicao.lista.so_disponiveis": "false" });
    const grupo = screen.getByRole("group", { name: textos.indisponivelTitulo });
    fireEvent.click(within(grupo).getByRole("radio", { name: new RegExp(`^${textos.indisponivel[valor].titulo}`) }));
    expect(gravar).toHaveBeenCalledWith({ chave: REGRA, valor }, expect.anything());
  });

  it("mostra os dois botões do WhatsApp dentro do limite de 20 caracteres", () => {
    abrir({ "ia.distribuicao.lista.so_disponiveis": "false" });
    for (const botao of [textos.botaoDisponivel, textos.botaoEsse]) {
      expect(screen.getByText(botao)).toBeInTheDocument();
      expect(botao.length).toBeLessThanOrEqual(20);
    }
  });

  it("CRM sem as chaves novas não mostra a seção", () => {
    abrir({ "ia.distribuicao.lista.so_disponiveis": undefined, [REGRA]: undefined });
    expect(titulo(textos.opcoesTitulo)).not.toBeInTheDocument();
  });

  it("sem permissão, tudo fica só para leitura", () => {
    abrir({ "ia.distribuicao.lista.so_disponiveis": "false" }, false);
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
  });
});
