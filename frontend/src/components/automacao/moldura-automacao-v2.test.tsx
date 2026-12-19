import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TEXTOS_AUTOMACAO_V2_PADRAO } from "@/lib/config/textos-automacao-v2.padrao";

vi.mock("@/components/shell/cabecalho-lista-v2", () => ({ CabecalhoListaV2: () => null }));
vi.mock("@/lib/gestao/use-capacidades", () => ({ useCapacidades: () => ({ pode: () => true }) }));
vi.mock("@/lib/config/textos-provider", () => ({
  useTextos: () => ({
    menu: { grupoGestao: "Gestão" },
    gestao: { v2: { buscaGlobal: "Buscar" } },
    automacao: {
      titulo: "Automação",
      emBreve: { selo: "Em breve", parametro: "Sem efeito." },
      v2: TEXTOS_AUTOMACAO_V2_PADRAO,
    },
  }),
}));

import { MolduraAutomacaoV2 } from "./moldura-automacao-v2";

function montar(administrador: boolean, selecionar = vi.fn(), produtos = false) {
  render(
    <MolduraAutomacaoV2 aba="geral" administrador={administrador} produtos={produtos} contagens={{ conhecimento: "15" }} onSelecionar={selecionar} resumo={null}>
      <p>Conteúdo</p>
    </MolduraAutomacaoV2>,
  );
  return within(screen.getByRole("navigation"));
}

describe("MolduraAutomacaoV2", () => {
  it("agrupa o menu em assistente e mensagens, na ordem da tarefa, com tudo habilitado", () => {
    const menu = montar(true);

    const nomes = (grupo: string) => within(menu.getByRole("group", { name: grupo })).getAllByRole("button")
      .map((botao) => botao.textContent?.replace(/[^\p{L} -]/gu, "").trim());
    expect(nomes("Assistente de IA")).toEqual(["Personalidade", "Base de conhecimento", "Distribuição", "Funil e comandos"]);
    expect(nomes("Mensagens automáticas")).toEqual(["Mensagens do sistema", "Regras de envio", "Follow-up", "Fidelização"]);
    for (const botao of menu.getAllByRole("button")) expect(botao).toBeEnabled();
    // O número é só visual: não entra no nome do botão.
    expect(menu.getByRole("button", { name: "Base de conhecimento" })).toHaveTextContent("15");
    expect(menu.getAllByRole("button").at(-1)).toHaveTextContent("Avançado");
  });

  it("com o catálogo ligado, Produtos entra depois da Base de conhecimento", () => {
    const menu = montar(true, vi.fn(), true);
    const nomes = within(menu.getByRole("group", { name: "Assistente de IA" })).getAllByRole("button")
      .map((botao) => botao.textContent?.replace(/[^\p{L} -]/gu, "").trim());
    expect(nomes).toEqual(["Personalidade", "Base de conhecimento", "Produtos", "Distribuição", "Funil e comandos"]);
  });

  it("cada item tem um ícone diferente", () => {
    const menu = montar(true, vi.fn(), true);
    const icones = menu.getAllByRole("button").map((botao) => botao.querySelector('[data-slot="icone-frontend-v2"]')?.textContent);
    expect(new Set(icones).size).toBe(icones.length);
  });

  it("só mostra Avançado para administrador", () => {
    const menu = montar(false);
    expect(menu.queryByRole("button", { name: "Avançado" })).not.toBeInTheDocument();
  });

  it("avisa qual aba foi escolhida", () => {
    const selecionar = vi.fn();
    const menu = montar(true, selecionar);
    fireEvent.click(menu.getByRole("button", { name: "Mensagens do sistema" }));
    expect(selecionar).toHaveBeenCalledWith("sistema");
  });
});
