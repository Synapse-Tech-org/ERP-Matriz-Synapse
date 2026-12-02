import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { ReactNode } from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TextosSchema } from "@/lib/config/schema";
import { TextosProvider } from "@/lib/config/textos-provider";
import type { FonteDeTelefonia } from "@/lib/telefonia/porta";
import { AberturaDeLigacaoContext } from "@/lib/telefonia/use-telefonia";

import { BotaoLigar } from "./apoio";
import { qualidadeDaVariacao } from "./cartoes-metricas";
import { textoDoPasso } from "./drawer-chamada";
import { ExigeTelefonia } from "./exige-telefonia";
import { marcasDoEixo } from "./grafico-ligacoes";
import { SeloDeConexao } from "./pagina-telefonia";
import { PlayerDeGravacao, ProvedorDeReproducao } from "./player-gravacao";
import { PorAtendente } from "./por-atendente";

const funcionalidades = vi.hoisted(() => ({
  estado: { isPending: false, isError: false, data: [] as string[], refetch: () => undefined },
}));
vi.mock("@/lib/config/use-funcionalidades", () => ({ useFuncionalidadesHabilitadas: () => funcionalidades.estado }));

const textos = TextosSchema.parse(JSON.parse(readFileSync(resolve(
  dirname(fileURLToPath(import.meta.url)), "../../../../backend/crm-app/src/main/resources/textos.json",
), "utf8")));
const t = textos.telefonia;

function comTextos(filhos: ReactNode) {
  return render(<TextosProvider textos={textos}>{filhos}</TextosProvider>);
}

describe("ExigeTelefonia", () => {
  beforeEach(() => {
    funcionalidades.estado = { isPending: false, isError: false, data: [], refetch: () => undefined };
  });

  it("flag desligada: não renderiza nada da Telefonia", () => {
    comTextos(<ExigeTelefonia><p>conteúdo da telefonia</p></ExigeTelefonia>);
    expect(screen.queryByText("conteúdo da telefonia")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: t.indisponivel.titulo })).toBeInTheDocument();
  });

  it("enquanto as flags carregam também não renderiza", () => {
    funcionalidades.estado = { ...funcionalidades.estado, isPending: true };
    comTextos(<ExigeTelefonia><p>conteúdo da telefonia</p></ExigeTelefonia>);
    expect(screen.queryByText("conteúdo da telefonia")).not.toBeInTheDocument();
  });

  it("flag ligada: mostra a tela", () => {
    funcionalidades.estado = { ...funcionalidades.estado, data: ["telefonia"] };
    comTextos(<ExigeTelefonia><p>conteúdo da telefonia</p></ExigeTelefonia>);
    expect(screen.getByText("conteúdo da telefonia")).toBeInTheDocument();
  });
});

describe("PlayerDeGravacao", () => {
  it("pede uma URL nova à fonte a cada play", async () => {
    const obterUrlDaGravacao = vi.fn<(id: string) => Promise<string>>()
      .mockResolvedValueOnce("demonstracao://1")
      .mockResolvedValueOnce("demonstracao://2");
    const fonte = { modo: "demonstracao", simulaReproducao: true, obterUrlDaGravacao } as unknown as FonteDeTelefonia;
    comTextos(
      <ProvedorDeReproducao>
        <PlayerDeGravacao gravacaoId="g1" duracaoSegundos={60} fonte={fonte} />
      </ProvedorDeReproducao>,
    );

    fireEvent.click(screen.getByRole("button", { name: t.player.ouvir }));
    fireEvent.click(await screen.findByRole("button", { name: t.player.pausar }));
    fireEvent.click(await screen.findByRole("button", { name: t.player.ouvir }));
    await screen.findByRole("button", { name: t.player.pausar });

    expect(obterUrlDaGravacao).toHaveBeenCalledTimes(2);
    expect(obterUrlDaGravacao).toHaveBeenNthCalledWith(2, "g1");
  });

  it("falha ao obter a URL mostra erro e não toca", async () => {
    const fonte = {
      modo: "demonstracao",
      simulaReproducao: true,
      obterUrlDaGravacao: vi.fn().mockRejectedValue(new Error("expirada")),
    } as unknown as FonteDeTelefonia;
    comTextos(
      <ProvedorDeReproducao>
        <PlayerDeGravacao gravacaoId="g1" duracaoSegundos={60} fonte={fonte} />
      </ProvedorDeReproducao>,
    );
    fireEvent.click(screen.getByRole("button", { name: t.player.ouvir }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.player.erro);
    expect(screen.getByRole("button", { name: t.player.ouvir })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("BotaoLigar", () => {
  const alvo = { nome: "Vidraçaria", numero: "(61) 98102-3344", canal: "whatsapp" as const, ramal: null, ehLead: true };

  it("sem quem abra a janela de ligação fica desabilitado e explica o porquê", () => {
    comTextos(<BotaoLigar alvo={alvo} rotulo="Ligar">Ligar</BotaoLigar>);
    const botao = screen.getByRole("button", { name: "Ligar" });
    expect(botao).toBeDisabled();
    expect(botao).toHaveAttribute("title", t.retornos.ligarIndisponivel);
  });

  it("com o provedor, entrega o alvo a quem abre a ligação", () => {
    const abrir = vi.fn();
    comTextos(
      <AberturaDeLigacaoContext.Provider value={abrir}>
        <BotaoLigar alvo={alvo} rotulo="Ligar">Ligar</BotaoLigar>
      </AberturaDeLigacaoContext.Provider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ligar" }));
    expect(abrir).toHaveBeenCalledWith(alvo);
  });
});

describe("PorAtendente", () => {
  const atendentes = [
    { id: "a", nome: "Ana Beatriz", ramal: "30", fixo: 10, whatsapp: 10, perdidas: 1, faladoSegundos: 600 },
    { id: "b", nome: "Bruno Costa", ramal: "21", fixo: 2, whatsapp: 3, perdidas: 6, faladoSegundos: 1800 },
  ];

  function nomesNaOrdem() {
    const tabela = screen.getByRole("table", { name: t.atendentes.titulo });
    return within(tabela).getAllByRole("row").slice(1).map((linha) => within(linha).getAllByRole("cell")[0].textContent ?? "");
  }

  it("começa por atendidas e reordena pelo cabeçalho clicado", async () => {
    comTextos(<PorAtendente atendentes={atendentes} />);
    expect(nomesNaOrdem()[0]).toContain("Ana Beatriz");

    fireEvent.click(screen.getByRole("button", { name: t.atendentes.perdidas }));
    await waitFor(() => expect(nomesNaOrdem()[0]).toContain("Bruno Costa"));
    expect(screen.getByRole("button", { name: t.atendentes.perdidas }).closest("[role=columnheader]"))
      .toHaveAttribute("aria-sort", "descending");
  });
});

describe("SeloDeConexao", () => {
  it("o texto segue o estado que a porta devolve, canal por canal", () => {
    const { rerender } = comTextos(<SeloDeConexao estado={{ fixo: "conectado", whatsapp: "conectado" }} />);
    expect(screen.getByText(t.conexao.ambos)).toHaveAttribute("data-completo", "true");
    rerender(<TextosProvider textos={textos}><SeloDeConexao estado={{ fixo: "conectado", whatsapp: "desconectado" }} /></TextosProvider>);
    expect(screen.getByText(t.conexao.soFixo)).toHaveAttribute("data-completo", "false");
    rerender(<TextosProvider textos={textos}><SeloDeConexao estado={{ fixo: "desconectado", whatsapp: "conectado" }} /></TextosProvider>);
    expect(screen.getByText(t.conexao.soWhatsapp)).toBeInTheDocument();
    rerender(<TextosProvider textos={textos}><SeloDeConexao estado={{ fixo: "desconectado", whatsapp: "desconectado" }} /></TextosProvider>);
    expect(screen.getByText(t.conexao.nenhum)).toBeInTheDocument();
  });
});

describe("funções de apresentação", () => {
  it("qualidadeDaVariacao: a cor segue o sentido bom da métrica", () => {
    expect(qualidadeDaVariacao(12, true)).toBe("true");
    expect(qualidadeDaVariacao(-4, false)).toBe("true");
    expect(qualidadeDaVariacao(18, false)).toBe("false");
    expect(qualidadeDaVariacao(0, true)).toBe("neutro");
  });

  it("textoDoPasso formata a espera dentro do texto do catálogo", () => {
    const passo = { evento: "ninguem_atendeu", tom: "vermelho", momento: null, valores: { espera: "32" } } as const;
    const { titulo, detalhe } = textoDoPasso({ ...passo, valores: { ...passo.valores } }, t);
    expect(titulo).toBe(t.caminho.ninguem_atendeu.split("|")[0]);
    expect(detalhe).toContain("32s");
    expect(detalhe).not.toContain("{espera}");
  });

  it("marcasDoEixo arredonda o topo para um passo legível", () => {
    expect(marcasDoEixo(27)).toEqual([0, 10, 20, 30]);
    expect(marcasDoEixo(0)).toEqual([0, 3, 7, 10]);
    expect(marcasDoEixo(130)).toEqual([0, 50, 100, 150]);
  });
});
