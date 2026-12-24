import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cartoesFixture, prepararFrontendV2 } from "./fixtures/frontend-v2";
import type { SnapshotOperacional } from "../src/lib/atendimento/painel-operacional";

// E236 §6: header do card de Atendimentos V2, janela Filtros e janela Novo atendimento.
const textos = JSON.parse(readFileSync(resolve("../backend/crm-app/src/main/resources/textos.json"), "utf8"));
const lista = textos.atendimentos.lista;
const jf = textos.atendimentos.janelaFiltros;
const pasta = "../docs/telefonia/capturas";
const usuarioId = "a0000000-0000-4000-8000-000000000001";
const FLAGS = ["atendimentos_layout_v2", "telefonia", "chat_interno"];
const lead = cartoesFixture[0].leadNome;
const CONTRASTE_MINIMO = 4.5;
// Cabeçalho completo: o ⋯ só existe para quem tem algum item no menu (E243).
const COM_MENU = { acessaGestao: true, capacidadesExtras: ["automacao.ver"] };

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

/** Todos os botões do header inteiros na coluna da lista e na tela, na mesma linha e sem sobreposição. */
async function conferirBotoesDoHeader(page: Page) {
  const coluna = await page.locator('[data-slot="lista-conversas"]').boundingBox();
  const tela = page.viewportSize();
  const caixas = await acoes(page).locator(':scope > :not([data-slot="lista-conversas-espaco"])').evaluateAll((filhos) =>
    filhos.map((filho) => {
      const r = filho.getBoundingClientRect();
      return { slot: filho.getAttribute("data-slot"), x: r.x, y: r.y, largura: r.width, altura: r.height };
    }));
  expect(caixas.map((caixa) => caixa.slot)).toEqual(["lista-conversas-menu", "dashboard-sino", "lista-filtros",
    "lista-grupos-internos", "lista-visao-geral", "nova-ligacao", "novo-atendimento"]);
  for (const [indice, caixa] of caixas.entries()) {
    expect(caixa.largura, caixa.slot ?? "").toBeGreaterThanOrEqual(40);
    expect(caixa.x, caixa.slot ?? "").toBeGreaterThanOrEqual((coluna?.x ?? 0) - 0.5);
    expect(caixa.x + caixa.largura, caixa.slot ?? "").toBeLessThanOrEqual((coluna?.x ?? 0) + (coluna?.width ?? 0) + 0.5);
    expect(caixa.x + caixa.largura, caixa.slot ?? "").toBeLessThanOrEqual(tela?.width ?? 0);
    expect(Math.abs(caixa.y - caixas[0].y), caixa.slot ?? "").toBeLessThan(1);
    const proxima = caixas[indice + 1];
    if (proxima) expect(caixa.x + caixa.largura, `${caixa.slot} × ${proxima.slot}`).toBeLessThanOrEqual(proxima.x + 0.5);
  }
}

/** Razão de contraste WCAG do texto sobre o fundo efetivo da linha (fundo translúcido composto sobre a janela). */
async function contrasteDaLinha(linha: Locator): Promise<number> {
  return linha.evaluate((elemento) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const pintar = (cor: string) => {
      ctx.fillStyle = "#010203";
      ctx.fillStyle = cor;
      if (ctx.fillStyle === "#010203" && cor !== "#010203") throw new Error(`cor não suportada pelo canvas: ${cor}`);
      ctx.fillRect(0, 0, 1, 1);
    };
    const ler = () => Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
    const janela = elemento.closest('[data-slot="janela-filtros"]')!;
    pintar("#ffffff");
    pintar(getComputedStyle(janela).backgroundColor);
    pintar(getComputedStyle(elemento).backgroundColor);
    const fundo = ler();
    pintar(`rgb(${fundo.join(",")})`);
    pintar(getComputedStyle(elemento).color);
    const texto = ler();
    const luminancia = (rgb: number[]) => {
      const [r, g, b] = rgb.map((canal) => {
        const c = canal / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [clara, escura] = [luminancia(fundo), luminancia(texto)].sort((a, b) => b - a);
    return (clara + 0.05) / (escura + 0.05);
  });
}

test("ordem do header, Painel sem azul e Nova ligação só com a flag", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const fixture = await prepararFrontendV2(page, { ...COM_MENU, features: FLAGS, painelOperacional: painel(), contatosChat: [], iniciaConversa: true });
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

test("sem a flag de telefonia o header não tem Nova ligação", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepararFrontendV2(page, { ...COM_MENU, features: ["atendimentos_layout_v2"], painelOperacional: painel(), iniciaConversa: true });
  await page.goto("/atendimentos");
  await expect(acoes(page).locator('[data-slot="novo-atendimento"]')).toBeVisible();
  await expect(acoes(page).locator('[data-slot="nova-ligacao"]')).toHaveCount(0);
});

for (const tema of ["claro", "escuro"] as const) {
  for (const [largura, altura] of [[1440, 900], [390, 844]] as const) {
    test(`header, Filtros e Novo atendimento ${tema} em ${largura}px`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      await noTema(page, tema);
      const fixture = await prepararFrontendV2(page, { ...COM_MENU, features: FLAGS, painelOperacional: painel(), contatosChat: [], iniciaConversa: true });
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

      const novas = new RegExp(textos.painelOperacional.novas);
      await janelaFiltros(page).getByRole("button", { name: novas }).click();
      await expect(janelaFiltros(page)).toHaveCount(0);
      await expect.poll(() => fixture.requisicoes.some((rota) => rota.includes("/painel-operacional/fila?") && rota.includes("sinal=NOVAS"))).toBe(true);
      await page.getByRole("button", { name: lista.adicionarFiltro }).click();
      await expect(janelaFiltros(page)).toBeVisible();
      // Item ativo: texto --primary sobre 10% de --primary (E236 §6, contraste AA de texto normal).
      const ativo = janelaFiltros(page).getByRole("button", { name: novas });
      await expect(ativo).toHaveAttribute("aria-pressed", "true");
      const contraste = await contrasteDaLinha(ativo);
      test.info().annotations.push({ type: "contraste-item-ativo", description: `${tema} ${largura}px: ${contraste.toFixed(2)}:1` });
      expect(contraste).toBeGreaterThanOrEqual(CONTRASTE_MINIMO);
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

// Larguras intermediárias com todos os botões (telefonia, chat interno e painel operacional ligados).
for (const [largura, altura] of [[1024, 768], [1280, 800]] as const) {
  for (const comFicha of [false, true]) {
    test(`header V2 em ${largura}px ${comFicha ? "com" : "sem"} a ficha do lead`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      const fixture = await prepararFrontendV2(page, { ...COM_MENU, features: FLAGS, painelOperacional: painel(), contatosChat: [], iniciaConversa: true });
      await page.goto("/atendimentos");
      await expect(acoes(page)).toBeVisible();
      if (comFicha) {
        await page.getByRole("button").filter({ hasText: lead }).first().click();
        await expect(page.locator('[data-slot="cabecalho-conversa"]')).toBeVisible();
        const ficha = page.locator('[data-slot="coluna-detalhes"]');
        if (!(await ficha.isVisible())) await page.locator(`button[aria-label="${textos.atendimentos.painel.reabrir}"]:visible`).first().click();
        await expect(ficha).toBeVisible();
      }
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${pasta}/header-${comFicha ? "com-ficha" : "sem-ficha"}-claro-${largura}.png`, style: "nextjs-portal { display: none }" });
      if (comFicha && !(await acoes(page).isVisible())) {
        // Grade em coluna única (modoDaGrade, anterior ao E236): conversa e ficha ocupam a área e a lista
        // inteira sai de cena — nenhum botão do header fica cortado ou sobreposto.
        await expect(page.locator('[data-slot="lista-conversas"]')).toBeHidden();
        test.info().annotations.push({ type: "grade", description: `${largura}px com ficha: lista oculta pela grade` });
      } else {
        await conferirBotoesDoHeader(page);
      }
      expect(fixture.desconhecidas).toEqual([]);
    });
  }
}
