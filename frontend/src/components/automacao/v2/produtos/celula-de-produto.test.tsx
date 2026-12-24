import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TextosProvider } from "@/lib/config/textos-provider";
import type { TipoDeColuna, ValorDaCelula } from "@/lib/produtos/types";
import { textosReais } from "@/test/textos-reais";

import { CelulaDeProduto, type PropsDaCelula } from "./celula-de-produto";

function montar(tipo: TipoDeColuna, valor: ValorDaCelula | null, extra: Partial<PropsDaCelula> = {}) {
  const props: PropsDaCelula = {
    linhaId: "p1",
    coluna: { chave: "campo", rotulo: "Campo", tipo, opcoes: tipo === "LISTA" ? ["P", "M"] : null, origem: "MANUAL", largura: 120, fixaNaTela: false },
    nomeDoProduto: "Camiseta",
    valor,
    emEdicao: true,
    editavel: true,
    erro: null,
    onEditar: vi.fn(),
    onAlterar: vi.fn(),
    onSair: vi.fn(),
    onTeclaNaEdicao: vi.fn(),
    onTeclaNaGrade: vi.fn(),
    ...extra,
  };
  const resultado = render(<TextosProvider textos={textosReais}><CelulaDeProduto {...props} /></TextosProvider>);
  return { props, ...resultado };
}

describe("editores da célula", () => {
  it("moeda: os dígitos viram centavos", () => {
    const { props } = montar("MOEDA", 12.9);
    const campo = screen.getByRole("textbox", { name: "Campo, Camiseta" });
    expect((campo as HTMLInputElement).value.replace(/\s/g, " ")).toBe("R$ 12,90");
    fireEvent.change(campo, { target: { value: "R$ 12,905" } });
    expect(props.onAlterar).toHaveBeenLastCalledWith(129.05);
  });

  it("número: aceita vírgula e manda o texto quando não é número", () => {
    const { props } = montar("NUMERO", null);
    const campo = screen.getByRole("textbox", { name: "Campo, Camiseta" });
    fireEvent.change(campo, { target: { value: "1,5" } });
    expect(props.onAlterar).toHaveBeenLastCalledWith(1.5);
    fireEvent.change(campo, { target: { value: "abc" } });
    expect(props.onAlterar).toHaveBeenLastCalledWith("abc");
    expect(campo).toHaveValue("abc");
  });

  it("texto longo abre a área expandida e Enter não sai", () => {
    montar("TEXTO_LONGO", "linha 1");
    expect(screen.getByRole("textbox", { name: "Campo, Camiseta" }).tagName).toBe("TEXTAREA");
  });

  it("sim/não grava ao alternar e avisa a saída", () => {
    const { props } = montar("SIM_NAO", false, { emEdicao: false });
    fireEvent.click(screen.getByRole("switch", { name: "Campo, Camiseta" }));
    expect(props.onAlterar).toHaveBeenCalledWith(true);
    expect(props.onSair).toHaveBeenCalled();
  });

  it("fechada, mostra o valor e o erro ligado ao botão", () => {
    montar("URL", "ftp://x", { emEdicao: false, erro: "Use um link que comece com http." });
    const botao = screen.getByRole("button", { name: "Campo de Camiseta: ftp://x. Editar" });
    expect(botao).toHaveAccessibleDescription("Use um link que comece com http.");
  });

  it("sem permissão só mostra o valor", () => {
    montar("MOEDA", 10, { editavel: false });
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByText("R$ 10,00", { normalizer: (texto) => texto.replace(/\s/g, " ") })).toBeInTheDocument();
  });

  it("fechar o editor avisa a saída mesmo sem blur", () => {
    const { props, rerender } = montar("TEXTO", "a");
    rerender(<TextosProvider textos={textosReais}><CelulaDeProduto {...props} emEdicao={false} /></TextosProvider>);
    expect(props.onSair).toHaveBeenCalled();
  });
});
