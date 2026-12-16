import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ErroDeApi } from "@/lib/api/errors";
import { GestaoTextosSchema } from "@/lib/config/schema-gestao";
import type { CampoDaGestao } from "@/lib/gestao/campos-da-ficha";

const TEXTOS = GestaoTextosSchema.parse(undefined).configuracoesGerais.camposDaFicha;
const estado = vi.hoisted(() => ({
  campos: [] as CampoDaGestao[],
  salvar: vi.fn(),
  reordenar: vi.fn(),
  situacao: vi.fn(),
  falhaAoSalvar: null as unknown,
}));

vi.mock("@/lib/gestao/use-campos-da-ficha", () => ({
  useCamposParaGestao: () => ({ data: estado.campos, isLoading: false, isError: false, refetch: vi.fn() }),
  useSalvarCampoDaFicha: () => ({
    mutate: estado.salvar, isPending: false, isError: estado.falhaAoSalvar !== null, error: estado.falhaAoSalvar,
  }),
  useReordenarCampos: () => ({ mutate: estado.reordenar, isPending: false, error: null, reset: vi.fn() }),
  useAlterarSituacaoDoCampo: () => ({ mutate: estado.situacao, isPending: false, error: null, reset: vi.fn() }),
}));

import { SecaoCamposDaFicha } from "./secao-campos-da-ficha";

function campo(chave: string, rotulo: string, extra: Partial<CampoDaGestao> = {}): CampoDaGestao {
  return {
    chave, rotulo, tipo: "TEXTO", opcoes: [], obrigatorio: false, filtravel: false, ordem: 1, ativo: true,
    desativacaoBloqueada: false, ...extra,
  };
}

function abrirNovo() {
  fireEvent.click(screen.getByRole("button", { name: "Novo campo" }));
  return within(screen.getByRole("dialog"));
}

describe("SecaoCamposDaFicha", () => {
  beforeEach(() => {
    estado.campos = [campo("convenio", "Convênio"), campo("plano", "Plano")];
    estado.salvar.mockReset();
    estado.reordenar.mockReset();
    estado.situacao.mockReset();
    estado.falhaAoSalvar = null;
  });

  it("cria um campo com o nome aparado", () => {
    render(<SecaoCamposDaFicha textos={TEXTOS} editavel />);
    const dialogo = abrirNovo();
    fireEvent.change(dialogo.getByLabelText("Nome do campo"), { target: { value: "  Peso  " } });
    fireEvent.click(dialogo.getByRole("switch", { name: "Preenchimento obrigatório" }));
    fireEvent.click(dialogo.getByRole("button", { name: "Salvar" }));

    expect(estado.salvar).toHaveBeenCalledWith(
      { chave: null, definicao: { rotulo: "Peso", tipo: "TEXTO", opcoes: [], obrigatorio: true, filtravel: false } },
      expect.any(Object),
    );
  });

  it("não envia campo sem nome", () => {
    render(<SecaoCamposDaFicha textos={TEXTOS} editavel />);
    fireEvent.click(abrirNovo().getByRole("button", { name: "Salvar" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Informe o nome do campo.");
    expect(estado.salvar).not.toHaveBeenCalled();
  });

  it("edita mantendo a chave e as opções, uma por linha", () => {
    estado.campos = [campo("plano", "Plano", { tipo: "LISTA", opcoes: ["Ouro"] })];
    render(<SecaoCamposDaFicha textos={TEXTOS} editavel />);
    fireEvent.click(screen.getByRole("button", { name: "Editar Plano" }));
    const dialogo = within(screen.getByRole("dialog"));
    fireEvent.change(dialogo.getByLabelText("Opções (uma por linha)"), { target: { value: "Ouro\n\n Prata " } });
    fireEvent.click(dialogo.getByRole("button", { name: "Salvar" }));

    expect(estado.salvar).toHaveBeenCalledWith(
      { chave: "plano", definicao: expect.objectContaining({ opcoes: ["Ouro", "Prata"], tipo: "LISTA" }) },
      expect.any(Object),
    );
  });

  it("mostra o motivo da recusa do backend", () => {
    estado.falhaAoSalvar = new ErroDeApi(409, { codigo: "TIPO_COM_DADOS" }, "recusa");
    render(<SecaoCamposDaFicha textos={TEXTOS} editavel />);
    abrirNovo();

    expect(screen.getByRole("alert")).toHaveTextContent("há clientes com este campo preenchido");
  });

  it("reordena pelas setas enviando todas as chaves ativas", () => {
    render(<SecaoCamposDaFicha textos={TEXTOS} editavel />);
    expect(screen.getByRole("button", { name: "Subir Convênio" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Subir Plano" }));

    expect(estado.reordenar).toHaveBeenCalledWith(["plano", "convenio"]);
  });

  it("desativa só depois de confirmar e reativa pela lista de desativados", () => {
    estado.campos = [...estado.campos, campo("antigo", "Antigo", { ativo: false })];
    render(<SecaoCamposDaFicha textos={TEXTOS} editavel />);

    fireEvent.click(screen.getByRole("button", { name: "Desativar Convênio" }));
    expect(estado.situacao).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Desativar" }));
    expect(estado.situacao).toHaveBeenLastCalledWith({ chave: "convenio", ativo: false }, expect.any(Object));
  });

  it("reativa um campo desativado", () => {
    estado.campos = [campo("antigo", "Antigo", { ativo: false })];
    render(<SecaoCamposDaFicha textos={TEXTOS} editavel />);
    expect(screen.getByText("Nenhum campo cadastrado.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reativar Antigo" }));

    expect(estado.situacao).toHaveBeenCalledWith({ chave: "antigo", ativo: true }, expect.any(Object));
  });

  it("não deixa desativar a data de nascimento com o aniversário ligado e explica", () => {
    estado.campos = [campo("data_nascimento", "Data de nascimento", { tipo: "DATA", desativacaoBloqueada: true })];
    render(<SecaoCamposDaFicha textos={TEXTOS} editavel />);

    expect(screen.getByRole("button", { name: "Desativar Data de nascimento" })).toBeDisabled();
    expect(screen.getByText(TEXTOS.aniversarioLigado)).toBeInTheDocument();
  });

  it("sem permissão de editar só mostra a lista", () => {
    render(<SecaoCamposDaFicha textos={TEXTOS} editavel={false} />);

    expect(screen.getByText("Convênio")).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
