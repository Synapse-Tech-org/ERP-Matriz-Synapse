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
      emBreve: { selo: "Em breve", personalidade: "Personalidade da IA", parametro: "Sem efeito." },
      v2: TEXTOS_AUTOMACAO_V2_PADRAO,
    },
  }),
}));

import { MolduraAutomacaoV2 } from "./moldura-automacao-v2";

function montar(administrador: boolean, selecionar = vi.fn()) {
  render(
    <MolduraAutomacaoV2 aba="geral" administrador={administrador} onSelecionar={selecionar} resumo={null}>
      <p>Conteúdo</p>
    </MolduraAutomacaoV2>,
  );
  return within(screen.getByRole("navigation"));
}

describe("MolduraAutomacaoV2", () => {
  it("agrupa o menu em assistente e mensagens, na ordem da tarefa, com tudo habilitado", () => {
    const menu = montar(true);

    const nomes = (grupo: string) => within(menu.getByRole("group", { name: grupo })).getAllByRole("button")
      .map((botao) => botao.textContent?.replace("Em breve", "").replace(/[^\p{L} -]/gu, "").trim());
    expect(nomes("Assistente de IA")).toEqual(["Comportamento", "Personalidade", "Base de conhecimento", "Distribuição"]);
    expect(nomes("Mensagens automáticas")).toEqual(["Mensagens do sistema", "Follow-up", "Fidelização", "Finalização"]);
    for (const botao of menu.getAllByRole("button")) expect(botao).toBeEnabled();
    expect(menu.getByRole("button", { name: /Personalidade/ })).toHaveTextContent("Em breve");
    expect(menu.getAllByRole("button").at(-1)).toHaveTextContent("Avançado");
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
