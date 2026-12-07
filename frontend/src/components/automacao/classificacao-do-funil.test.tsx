import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ParametroAutomacao } from "@/lib/automacao/types";

import { ClassificacaoDoFunil } from "./classificacao-do-funil";

const atualizarParametro = vi.fn();

const TEXTOS = {
  automacao: {
    salvar: "Salvar", salvando: "Salvando...", erroSalvar: "Erro ao salvar.", erroFaixa: "Valor fora da faixa permitida.",
    classificacaoFunil: {
      titulo: "Classificação do funil",
      ajuda: "A Automação (n8n) classifica o lead na etapa do funil. O tempo é a inatividade do cliente antes de classificar.",
      tempo: "Tempo de inatividade", unidade: "minutos", etapasTitulo: "Quando usar cada etapa",
      etapasAjuda: "A Automação lê estas descrições.", quandoUsar: "Quando usar esta etapa", contador: "{atual}/{maximo}",
      somenteGestor: "Só gestores editam.", semEtapas: "Nenhuma etapa.", erroEtapas: "Erro etapas.",
    },
  },
};

vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => TEXTOS }));
// A lista de etapas tem teste próprio (descricoes-das-etapas.test.tsx) e precisa de QueryClient.
vi.mock("./descricoes-das-etapas", () => ({ DescricoesDasEtapas: () => null }));
vi.mock("@/lib/automacao/use-automacao", () => ({
  useAtualizarParametroAutomacao: () => ({ mutate: atualizarParametro, isPending: false, isError: false }),
}));

function parametros(habilitada: string, minutos = "5"): ParametroAutomacao[] {
  return [
    { chave: "funil.classificacao.habilitada", valor: habilitada, unidade: null, tipo: "BOOLEAN", valorMin: null, valorMax: null, descricao: "Classificação", atualizadoEm: "2026-12-06T00:00:00Z" },
    { chave: "funil.classificacao.inatividade_minutos", valor: minutos, unidade: "minutos", tipo: "INT", valorMin: 1, valorMax: 1440, descricao: "Inatividade", atualizadoEm: "2026-12-06T00:00:00Z" },
  ];
}

describe("ClassificacaoDoFunil", () => {
  beforeEach(() => atualizarParametro.mockReset());

  it("nasce desligada, mostra a ajuda e deixa o tempo desabilitado", () => {
    render(<ClassificacaoDoFunil parametros={parametros("false")} podeEditar />);

    expect(screen.getByRole("heading", { name: "Classificação do funil" })).toBeInTheDocument();
    expect(screen.getByText(TEXTOS.automacao.classificacaoFunil.ajuda)).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Classificação do funil" })).not.toBeChecked();
    expect(screen.getByLabelText("Tempo de inatividade")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
  });

  it("ligar o toggle salva a chave com 'true' pelo PUT existente", () => {
    render(<ClassificacaoDoFunil parametros={parametros("false")} podeEditar />);

    fireEvent.click(screen.getByRole("switch", { name: "Classificação do funil" }));

    expect(atualizarParametro).toHaveBeenCalledWith({ chave: "funil.classificacao.habilitada", valor: "true" });
  });

  it("ligada, habilita o tempo e salva o novo valor em minutos", () => {
    render(<ClassificacaoDoFunil parametros={parametros("true")} podeEditar />);
    const campo = screen.getByLabelText("Tempo de inatividade");
    expect(campo).toBeEnabled();
    expect(campo).toHaveValue(5);

    fireEvent.change(campo, { target: { value: "30" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar" }));

    expect(atualizarParametro).toHaveBeenCalledWith({ chave: "funil.classificacao.inatividade_minutos", valor: "30" });
  });

  it.each(["0", "1441", "2.5", ""])("recusa '%s' antes de enviar", (invalido) => {
    render(<ClassificacaoDoFunil parametros={parametros("true")} podeEditar />);

    fireEvent.change(screen.getByLabelText("Tempo de inatividade"), { target: { value: invalido } });

    expect(screen.getByRole("alert")).toHaveTextContent("Valor fora da faixa permitida.");
    expect(screen.getByRole("button", { name: "Salvar" })).toBeDisabled();
  });

  it("aceita os limites 1 e 1440", () => {
    render(<ClassificacaoDoFunil parametros={parametros("true")} podeEditar />);
    const campo = screen.getByLabelText("Tempo de inatividade");

    for (const limite of ["1", "1440"]) {
      fireEvent.change(campo, { target: { value: limite } });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Salvar" })).toBeEnabled();
    }
  });

  it("sem permissão de editar parâmetros, toggle e tempo ficam travados", () => {
    render(<ClassificacaoDoFunil parametros={parametros("true")} podeEditar={false} />);

    expect(screen.getByRole("switch", { name: "Classificação do funil" })).toHaveAttribute("data-disabled");
    expect(screen.getByLabelText("Tempo de inatividade")).toBeDisabled();
  });

  it("instância sem as chaves não mostra controle fantasma", () => {
    const { container } = render(<ClassificacaoDoFunil parametros={[]} podeEditar />);

    expect(container).toBeEmptyDOMElement();
  });
});
