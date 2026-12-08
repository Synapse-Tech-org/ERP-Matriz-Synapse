import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAuthStore } from "@/lib/auth/auth-store";
import { ProvedorDeCorDestaquePadrao } from "@/lib/config/cor-destaque-padrao";
import type { CorDeDestaque } from "@/lib/config/cores-de-destaque";
import { textosReais } from "@/test/textos-reais";

vi.mock("@/lib/config/textos-provider", () => ({ useTextos: () => textosReais }));

import { PreferenciasDeAparencia } from "./preferencias-de-aparencia";

const rotulos = textosReais.configuracoes.aparencia!.cores;

function renderizar(corDoTema?: CorDeDestaque) {
  return render(
    <ProvedorDeCorDestaquePadrao cor={corDoTema}>
      <PreferenciasDeAparencia />
    </ProvedorDeCorDestaquePadrao>,
  );
}

const botao = (nome: string) => screen.getByRole("button", { name: nome });

describe("cor de destaque na tela de Aparência", () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({ usuarioId: "ana" });
  });
  afterEach(() => useAuthStore.setState({ usuarioId: null }));

  it("oferece seis cores, com Vermelho no fim", () => {
    renderizar();
    const grupo = screen.getByRole("group", { name: textosReais.configuracoes.aparencia!.cor });

    expect(within(grupo).getAllByRole("button").map((opcao) => opcao.getAttribute("aria-label"))).toEqual([
      "Azul", "Índigo", "Petróleo", "Verde", "Âmbar", "Vermelho",
    ]);
    expect(botao("Vermelho")).toHaveAttribute("data-cor-destaque", "vermelho");
  });

  it("sem o token no tema, o padrão continua azul", () => {
    renderizar();

    expect(botao(rotulos.azul)).toHaveAttribute("aria-pressed", "true");
    expect(botao(rotulos.vermelho)).toHaveAttribute("aria-pressed", "false");
  });

  it("com corDestaquePadrao vermelho, quem não escolheu usa vermelho e nada é gravado", () => {
    renderizar("vermelho");

    expect(botao(rotulos.vermelho)).toHaveAttribute("aria-pressed", "true");
    expect(botao(rotulos.azul)).toHaveAttribute("aria-pressed", "false");
    expect(localStorage.getItem("synapse:aparencia:ana:cor")).toBeNull();
  });

  it("a escolha do usuário vence o padrão do tema, inclusive quando é azul", () => {
    localStorage.setItem("synapse:aparencia:ana:cor", "azul");
    renderizar("vermelho");

    expect(botao(rotulos.azul)).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem("synapse:aparencia:ana:cor")).toBe("azul");
  });

  it("Vermelho é selecionável e fica gravado para o usuário", () => {
    renderizar();

    fireEvent.click(botao(rotulos.vermelho));

    expect(botao(rotulos.vermelho)).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem("synapse:aparencia:ana:cor")).toBe("vermelho");
  });
});
