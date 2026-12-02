import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cartoesFixture, prepararFrontendV2 } from "./fixtures/frontend-v2";
import type { SnapshotOperacional } from "../src/lib/atendimento/painel-operacional";

// E236 Â§6: header do card de Atendimentos V2, janela Filtros e janela Novo atendimento.
const textos = JSON.parse(readFileSync(resolve("../backend/crm-app/src/main/resources/textos.json"), "utf8"));
const lista = textos.atendimentos.lista;
const jf = textos.atendimentos.janelaFiltros;
const pasta = "../docs/telefonia/capturas";
const usuarioId = "a0000000-0000-4000-8000-000000000001";
const FLAGS = ["atendimentos_layout_v2", "telefonia", "chat_interno"];

function painel(): SnapshotOperacional {
  const agora = new Date();
  const depois = new Date(agora.getTime() + 3_600_000).toISOString();
  const contagens = (parcial: Partial<SnapshotOperacional["equipe"][number]["contagens"]>) => ({
    novasMensagens: 0, novasConversas: 0, ativos: 0, pendentes: 0, semResposta: 0, finalizados: 0, emAberto: 0, potenciais: 0, esperaDesde: null, ...parcial,
  });
  return {
    atualizadoEm: agora.toISOString(), finalizadosInicio: agora.toISOString(), finalizadosFim: depois, proximaTransicaoEm: depois,
    fuso: "America/Sao_Paulo", limiteMinutos: 20,
    equipe: [
      { atendenteId: cartoesFixture[0].atendenteId, nome: cartoesFixture[0].atendenteNome, fotoUrl: null, papel: "ATENDENTE", presenca: "ONLINE",
        entrada: false, elegivel: true, contagens: contagens({ novasMensagens: 2, novasConversas: 1, ativos: 4, pendentes: 1, semResposta: 1, emAberto: 5 }) },
      { atendenteId: null, nome: null, fotoUrl: null, papel: null, presenca: null, entrada: true, elegivel: false,
        contagens: contagens({ novasConversas: 1, emAberto: 2, potenciais: 2 }) },
    ],
  };
}

async function noTema(page: Page, tema: "claro" | "escuro") {
  await page.addInitScript(([chave, valor]) => window.localStorage.setItem(chave, valor), [`synapse:aparencia:${usuarioId}:tema`, tema] as const);
}

const acoes = (page: Page) => page.locator('[data-slot="lista-conversas-acoes"]');
const janelaFiltros = (page: Page) => page.getByRole("dialog", { name: jf.titulo });

test("ordem do header, Painel sem azul e Nova ligaÃ§Ã£o sÃ³ com a flag", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const fixture = await prepararFrontendV2(page, { features: FLAGS, painelOperacional: painel(), contatosChat: [], iniciaConversa: true });
  await page.goto("/atendimentos");
  await expect(acoes(page)).toBeVisible();
  const ordem = await acoes(page).locator(":scope > *").evaluateAll((filhos) => filhos.map((filho) => filho.getAttribute("data-slot")));
  expect(ordem).toEqual(["lista-conversas-menu", "dashboard-sino", "lista-conversas-espaco", "lista-filtros",
    "lista-grupos-internos", "lista-visao-geral", "nova-ligacao", "novo-atendimento"]);

  const fundo = (slot: string) => acoes(page).locator(`[data-slot="${slot}"]`).evaluate((botao) => getComputedStyle(botao).backgroundColor);
  const [painelFundo, filtrosFundo, novoFundo, ligacaoFundo] = await Promise.all(
    ["lista-visao-geral", "lista-filtros", "novo-atendimento", "nova-ligacao"].map(fundo));
  expect(painelFundo).toBe(filtrosFundo);
  expect(painelFundo).not.toBe(novoFundo);
  expect(ligacaoFundo).toBe(novoFundo);
  const tamanho = await acoes(page).locator('[data-slot="lista-visao-geral"]').boundingBox();
  expect([Math.round(tamanho?.width ?? 0), Math.round(tamanho?.height ?? 0)]).toEqual([41, 41]);
  expect(fixture.desconhecidas).toEqual([]);
});

test("sem a flag de telefonia o header nÃ£o tem Nova ligaÃ§Ã£o", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepararFrontendV2(page, { features: ["atendimentos_layout_v2"], painelOperacional: painel(), iniciaConversa: true });
  await page.goto("/atendimentos");
  await expect(acoes(page).locator('[data-slot="novo-atendimento"]')).toBeVisible();
  await expect(acoes(page).locator('[data-slot="nova-ligacao"]')).toHaveCount(0);
});

for (const tema of ["claro", "escuro"] as const) {
  for (const [largura, altura] of [[1440, 900], [390, 844]] as const) {
    test(`header, Filtros e Novo atendimento ${tema} em ${largura}px`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      await noTema(page, tema);
      const fixture = await prepararFrontendV2(page, { features: FLAGS, painelOperacional: painel(), contatosChat: [], iniciaConversa: true });
      const erros: string[] = [];
      page.on("pageerror", (erro) => erros.push(erro.message));

      await page.goto("/atendimentos");
      // No celular a página abre na Visão geral; "Ver conversas" mostra a lista com o header.
      if (largura <= 640) await page.getByRole("button", { name: textos.painelOperacional.verConversas }).click();
      await expect(acoes(page)).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${pasta}/header-${tema}-${largura}.png`, style: "nextjs-portal { display: none }" });

      await acoes(page).getByRole("button", { name: lista.filtros }).click();
      await expect(janelaFiltros(page)).toBeVisible();
      const esquecidos = janelaFiltros(page).getByRole("button", { name: jf.esquecidos });
      await expect(esquecidos).toBeDisabled();
      await expect(esquecidos).toHaveAttribute("title", jf.semSuporte);
      await expect(janelaFiltros(page)).toBeInViewport();
      await page.screenshot({ path: `${pasta}/filtros-${tema}-${largura}.png`, style: "nextjs-portal { display: none }" });

      await janelaFiltros(page).getByRole("button", { name: new RegExp(textos.painelOperacional.novas) }).click();
      await expect(janelaFiltros(page)).toHaveCount(0);
      await expect.poll(() => fixture.requisicoes.some((rota) => rota.includes("/painel-operacional/fila?") && rota.includes("sinal=NOVAS"))).toBe(true);
      await page.getByRole("button", { name: lista.adicionarFiltro }).click();
      await expect(janelaFiltros(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(janelaFiltros(page)).toHaveCount(0);

      await acoes(page).getByRole("button", { name: textos.atendimentos.novoContato.botao }).click();
      const novo = page.getByRole("dialog", { name: textos.atendimentos.novoContato.titulo });
      await expect(novo).toBeVisible();
      await expect(novo.getByLabel(textos.atendimentos.novoContato.whatsapp)).toBeVisible();
      await expect(novo).toBeInViewport({ ratio: 0.99 });
      await page.screenshot({ path: `${pasta}/novo-atendimento-${tema}-${largura}.png`, style: "nextjs-portal { display: none }" });

      expect(fixture.desconhecidas).toEqual([]);
      expect(erros.filter((erro) => !erro.includes("negative time stamp"))).toEqual([]);
    });
  }
}
