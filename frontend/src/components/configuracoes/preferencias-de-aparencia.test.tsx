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

  it("oferece o Padrão da empresa e depois as seis cores, com Vermelho no fim", () => {
    renderizar();
    const grupo = screen.getByRole("group", { name: textosReais.configuracoes.aparencia!.cor });

    expect(within(grupo).getAllByRole("button").map((opcao) => opcao.getAttribute("aria-label") ?? opcao.textContent)).toEqual([
      "Padrão da empresa", "Azul", "Índigo", "Petróleo", "Verde", "Âmbar", "Vermelho",
    ]);
    expect(botao("Vermelho")).toHaveAttribute("data-cor-destaque", "vermelho");
  });

  it.each<CorDeDestaque | undefined>([undefined, "vermelho"])(
    "quem não escolheu está no Padrão da empresa (corDestaquePadrao %s) e nada é gravado", (cor) => {
      renderizar(cor);

      expect(botao(rotulos.empresa)).toHaveAttribute("aria-pressed", "true");
      expect(botao(rotulos.azul)).toHaveAttribute("aria-pressed", "false");
      expect(botao(rotulos.vermelho)).toHaveAttribute("aria-pressed", "false");
      expect(localStorage.length).toBe(0);
    });

  it("azul gravado antes aparece como Padrão da empresa; escolhido agora, continua Azul", () => {
    localStorage.setItem("synapse:aparencia:ana:cor", "azul");
    const primeira = renderizar("vermelho");
    expect(botao(rotulos.empresa)).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(botao(rotulos.azul));
    primeira.unmount();
    renderizar("vermelho");

    expect(botao(rotulos.azul)).toHaveAttribute("aria-pressed", "true");
    expect(botao(rotulos.empresa)).toHaveAttribute("aria-pressed", "false");
  });

  it("a amostra da empresa usa o destaque do tema quando há um, e a primária da instância quando não há", () => {
    const comDestaque = renderizar("vermelho");
    expect(botao(rotulos.empresa).querySelector("span")).toHaveAttribute("data-cor-destaque", "vermelho");
    comDestaque.unmount();

    renderizar();
    const amostra = botao(rotulos.empresa).querySelector("span")!;
    expect(amostra).not.toHaveAttribute("data-cor-destaque");
    expect(amostra.className).toContain("--cor-empresa");
  });

  it("Vermelho é selecionável e fica gravado para o usuário", () => {
    renderizar();

    fireEvent.click(botao(rotulos.vermelho));

    expect(botao(rotulos.vermelho)).toHaveAttribute("aria-pressed", "true");
    expect(localStorage.getItem("synapse:aparencia:ana:destaque")).toBe("vermelho");
  });
});
