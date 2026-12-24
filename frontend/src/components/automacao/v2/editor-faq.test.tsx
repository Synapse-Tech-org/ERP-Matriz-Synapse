import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ParametroAutomacao } from "@/lib/automacao/types";
import { TEXTOS_AUTOMACAO_V2_PADRAO } from "@/lib/config/textos-automacao-v2.padrao";

const gravar = vi.hoisted(() => vi.fn());

vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => ({ automacao: { v2: TEXTOS_AUTOMACAO_V2_PADRAO } }) }));
vi.mock("@/lib/auth/auth-store", () => ({ useAuthStore: (seletor: (s: unknown) => unknown) => seletor({ papel: "GESTOR" }) }));
vi.mock("@/lib/automacao/use-automacao", () => ({
  useAtualizarParametroAutomacao: () => ({ mutateAsync: gravar, isPending: false, isError: false }),
}));

import { ProvedorDaAutomacaoV2 } from "./contexto";
import { EditorDeFaq } from "./editor-faq";

const { faq: t, comum } = TEXTOS_AUTOMACAO_V2_PADRAO;
const FAQ = [
  { pergunta: "Qual o horário?", resposta: "Das 8h às 18h.", ativo: true, categoria: "geral" },
  { pergunta: "Vocês entregam?", resposta: "Sim, na região.", ativo: false },
];

const parametro = (valor: string) => ({ chave: "ia.faq", valor, tipo: "TEXT" }) as ParametroAutomacao;
const tela = (valor: string, podeEditar = true) => (
  <ProvedorDaAutomacaoV2><EditorDeFaq parametro={parametro(valor)} podeEditar={podeEditar} /></ProvedorDaAutomacaoV2>
);
const abrir = (valor: string = JSON.stringify(FAQ), podeEditar = true) => render(tela(valor, podeEditar));
const celula = (coluna: "pergunta" | "resposta", numero: number) =>
  screen.getByRole("button", { name: new RegExp(`^${t[coluna]}, linha ${numero}:`) });
const campo = () => within(screen.getByRole("table")).getByRole("textbox");
const salvar = () => screen.getByRole("button", { name: comum.salvar });
const gravado = () => JSON.parse(gravar.mock.calls.at(-1)![0].valor);

beforeEach(() => {
  gravar.mockReset().mockResolvedValue(undefined);
});

describe("planilha da base de conhecimento", () => {
  it("mostra as linhas e quantas a IA usa", () => {
    abrir();
    expect(screen.getAllByRole("rowheader")).toHaveLength(2);
    expect(screen.getByText("2 linhas · 1 usada pela IA")).toBeInTheDocument();
  });

  it("edita na célula e grava o array inteiro, com campos desconhecidos e ordem", async () => {
    abrir();
    fireEvent.click(celula("resposta", 1));
    expect(campo()).toHaveFocus();
    fireEvent.change(campo(), { target: { value: "Das 9h às 17h." } });
    expect(gravar).not.toHaveBeenCalled();
    fireEvent.click(salvar());
    await waitFor(() => expect(gravar).toHaveBeenCalledTimes(1));
    expect(gravar.mock.calls[0][0].chave).toBe("ia.faq");
    expect(gravado()).toEqual([{ ...FAQ[0], resposta: "Das 9h às 17h." }, FAQ[1]]);
  });

  it("Tab avança de célula em célula, Shift+Tab volta e Esc devolve o foco", () => {
    abrir();
    fireEvent.click(celula("pergunta", 1));
    fireEvent.keyDown(campo(), { key: "Tab" });
    expect(campo()).toHaveValue(FAQ[0].resposta);
    fireEvent.keyDown(campo(), { key: "Tab" });
    expect(campo()).toHaveValue(FAQ[1].pergunta);
    fireEvent.keyDown(campo(), { key: "Tab", shiftKey: true });
    expect(campo()).toHaveValue(FAQ[0].resposta);
    fireEvent.keyDown(campo(), { key: "Escape" });
    expect(within(screen.getByRole("table")).queryByRole("textbox")).not.toBeInTheDocument();
    expect(celula("resposta", 1)).toHaveFocus();
  });

  it("linha nova só é gravada com os dois campos, e intocada não conta como alteração", async () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: t.nova }));
    expect(screen.queryByRole("button", { name: comum.salvar })).not.toBeInTheDocument();
    fireEvent.change(campo(), { target: { value: "Aceita cartão?" } });
    expect(salvar()).toBeDisabled();
    expect(screen.getByText(t.incompletas)).toBeInTheDocument();
    fireEvent.keyDown(campo(), { key: "Tab" });
    fireEvent.change(campo(), { target: { value: "Sim." } });
    fireEvent.click(salvar());
    await waitFor(() => expect(gravar).toHaveBeenCalled());
    expect(gravado()).toEqual([...FAQ, { pergunta: "Aceita cartão?", resposta: "Sim.", ativo: true }]);
  });

  it("“Usar” entra no rascunho e vai junto ao salvar", async () => {
    abrir();
    fireEvent.click(screen.getByRole("switch", { name: /Usar a linha 1/ }));
    fireEvent.click(salvar());
    await waitFor(() => expect(gravar).toHaveBeenCalled());
    expect(gravado()[0]).toEqual({ ...FAQ[0], ativo: false });
  });

  it("excluir pede confirmação e só vale depois de salvar", async () => {
    abrir();
    fireEvent.click(screen.getByRole("button", { name: /Excluir a linha 2/ }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: t.excluir }));
    expect(gravar).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: comum.salvar }));
    await waitFor(() => expect(gravar).toHaveBeenCalled());
    expect(gravado()).toEqual([FAQ[0]]);
  });

  it("a busca filtra mantendo o número da linha", () => {
    abrir();
    fireEvent.change(screen.getByRole("searchbox", { name: t.buscar }), { target: { value: "REGIAO" } });
    expect(screen.getAllByRole("rowheader").map((linha) => linha.textContent)).toEqual(["2"]);
    expect(screen.getByText(/mostrando 1/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: t.buscar }), { target: { value: "nada disso" } });
    expect(screen.getByText(t.semResultado)).toBeInTheDocument();
  });

  it("se salvar falha, o texto digitado fica e o erro aparece", async () => {
    gravar.mockRejectedValue(new Error("falhou"));
    abrir();
    fireEvent.click(celula("resposta", 1));
    fireEvent.change(campo(), { target: { value: "Novo" } });
    fireEvent.click(salvar());
    expect(await screen.findByText(comum.erroSalvar)).toBeInTheDocument();
    expect(campo()).toHaveValue("Novo");
  });

  it("avisa quando a base mudou em outro lugar durante a edição", () => {
    const { rerender } = abrir();
    fireEvent.click(celula("resposta", 1));
    fireEvent.change(campo(), { target: { value: "Novo" } });
    rerender(tela(JSON.stringify([FAQ[0]])));
    expect(screen.getByText(t.mudouEmOutroLugar)).toBeInTheDocument();
  });

  it("sem permissão, mostra o texto e nenhum controle de edição", () => {
    abrir(JSON.stringify(FAQ), false);
    expect(screen.getByText(FAQ[0].resposta)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.nova })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Excluir a linha/ })).not.toBeInTheDocument();
    for (const interruptor of screen.getAllByRole("switch")) expect(interruptor).toHaveAttribute("data-disabled");
  });

  it("valor ilegível vira aviso e não abre a planilha", () => {
    abrir('[{"pergunta":"sem resposta","ativo":true}]');
    expect(screen.getByText(comum.conteudoInvalidoTitulo)).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("vazia, oferece criar a primeira linha", () => {
    abrir("[]");
    fireEvent.click(screen.getByRole("button", { name: t.criarPrimeira }));
    expect(campo()).toHaveFocus();
  });
});
