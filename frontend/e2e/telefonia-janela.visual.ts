import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cartoesFixture, prepararFrontendV2 } from "./fixtures/frontend-v2";

const textos = JSON.parse(readFileSync(resolve("../backend/crm-app/src/main/resources/textos.json"), "utf8"));
const t = textos.telefonia;
const j = t.janela;
const pasta = "../docs/telefonia/capturas";
const usuarioId = "a0000000-0000-4000-8000-000000000001";
const TELEFONE = "(61) 3033-400";
const FLAGS = ["atendimentos_layout_v2", "telefonia"];
const lead = cartoesFixture[0].leadNome;

async function comoGestor(page: Page) {
  await page.route("**/api/auth/refresh", (rota) => rota.fulfill({
    json: {
      accessToken: ["fixture", Buffer.from(JSON.stringify({ sub: usuarioId, papel: "GESTOR" })).toString("base64url"), "unsigned"].join("."),
      expiraEmSegundos: 3600,
    },
  }));
}

async function noTema(page: Page, tema: "claro" | "escuro") {
  await page.addInitScript(([chave, valor]) => window.localStorage.setItem(chave, valor), [`synapse:aparencia:${usuarioId}:tema`, tema] as const);
}

const janela = (page: Page) => page.getByRole("dialog", { name: j.rotulo });

test("flag desligada: Atendimentos sem botão de ligação e sem janela", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const fixture = await prepararFrontendV2(page, { features: ["atendimentos_layout_v2"], telefoneDoLead: TELEFONE });
  await page.goto("/atendimentos");
  await expect(page.locator('[data-slot="lista-conversas-acoes"]')).toBeVisible();
  await expect(page.locator('[data-slot="nova-ligacao"]')).toHaveCount(0);
  await page.getByRole("button").filter({ hasText: lead }).first().click();
  await expect(page.locator('[data-slot="cabecalho-conversa"]')).toBeVisible();
  await expect(page.locator('[data-slot="ligar-para-lead"]')).toHaveCount(0);
  await expect(janela(page)).toHaveCount(0);
  expect(fixture.desconhecidas).toEqual([]);
});

for (const tema of ["claro", "escuro"] as const) {
  for (const [largura, altura] of [[1440, 900], [390, 844]] as const) {
    test(`janela de ligação ${tema} em ${largura}px`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      await noTema(page, tema);
      const fixture = await prepararFrontendV2(page, { features: FLAGS, telefoneDoLead: TELEFONE });
      const erros: string[] = [];
      page.on("pageerror", (erro) => erros.push(erro.message));

      await page.goto("/atendimentos");
      const largo = largura > 640;
      if (largo) {
        // Com a conversa aberta, a janela pousa acima do composer.
        await page.getByRole("button").filter({ hasText: lead }).first().click();
        await expect(page.locator('[data-slot="composer"] textarea')).toBeVisible();
      }
      await page.getByRole("button", { name: j.entrada.novaLigacao }).click();
      await expect(janela(page)).toBeVisible();
      await expect(janela(page).getByRole("button", { name: j.ligarLinha.replace("{nome}", lead) })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await page.screenshot({ path: `${pasta}/janela-discar-${tema}-${largura}.png` });

      if (largo) {
        const composer = await page.locator('[data-slot="composer"]').boundingBox();
        const caixa = await janela(page).boundingBox();
        expect((caixa?.y ?? 0) + (caixa?.height ?? 0)).toBeLessThanOrEqual(composer?.y ?? 0);
      }
      await janela(page).getByRole("button", { name: new RegExp(`^${lead}`) }).first().click();
      await janela(page).getByRole("button", { name: j.ligarPara.replace("{alvo}", lead) }).click();
      await expect(janela(page).getByText(j.chamada.chamando)).toBeVisible();
      await expect(janela(page).getByText(j.chamada.gravando)).toBeVisible({ timeout: 8_000 });
      await page.screenshot({ path: `${pasta}/janela-chamada-${tema}-${largura}.png` });

      const restaurar = j.barra.abrir.replace("{nome}", lead);
      await janela(page).getByRole("button", { name: j.minimizar }).click();
      await expect(janela(page).getByRole("button", { name: restaurar })).toBeVisible();
      await page.screenshot({ path: `${pasta}/janela-minimizada-${tema}-${largura}.png` });
      await janela(page).getByRole("button", { name: restaurar }).click();

      await janela(page).getByRole("button", { name: j.chamada.anotar }).click();
      await janela(page).getByRole("textbox", { name: j.chamada.notaTitulo }).fill("Retornar com a proposta na sexta.");
      await janela(page).getByRole("button", { name: j.chamada.desligar }).click();
      await expect(janela(page).getByText(j.fim.encerrada)).toBeVisible();
      await expect(janela(page).getByText(j.fim.demonstracao)).toBeVisible();
      await page.screenshot({ path: `${pasta}/janela-fim-${tema}-${largura}.png` });

      expect(fixture.desconhecidas).toEqual([]);
      expect(erros).toEqual([]);
    });
  }
}

test("ligar pelo header da conversa abre com o lead selecionado", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await prepararFrontendV2(page, { features: FLAGS, telefoneDoLead: TELEFONE });
  await page.goto("/atendimentos");
  await page.getByRole("button").filter({ hasText: lead }).first().click();
  // O header mede o transbordo com uma cópia oculta das ações: clica na visível.
  await page.locator('[data-slot="ligar-para-lead"]:visible').first().click();
  await expect(janela(page).getByRole("button", { name: j.ligarPara.replace("{alvo}", lead) })).toBeVisible();
});

test("teclado físico só com foco e a ligação da sessão aparece em Chamadas e gravações", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepararFrontendV2(page, { features: FLAGS, telefoneDoLead: TELEFONE });
  await comoGestor(page);
  await page.goto("/atendimentos");
  await page.getByRole("button").filter({ hasText: lead }).first().click();
  const composer = page.locator('[data-slot="composer"] textarea');
  await page.getByRole("button", { name: j.entrada.novaLigacao }).click();
  const busca = janela(page).getByRole("searchbox", { name: j.busca.clientes });
  await expect(busca).toBeFocused();

  await composer.click();
  await page.keyboard.type("123");
  await expect(busca).toHaveValue("");
  await expect(composer).toHaveValue("123");

  const abaTeclado = janela(page).getByRole("tab", { name: j.abas.teclado });
  await abaTeclado.click();
  const visor = janela(page).getByRole("textbox", { name: j.teclado.visor });
  await abaTeclado.focus();
  await page.keyboard.type("6130334099");
  await expect(visor).toHaveValue("6130334099");
  await page.keyboard.press("Backspace");
  await expect(visor).toHaveValue("613033409");
  await page.keyboard.type("8");
  await visor.press("Enter");
  await expect(janela(page).getByText(j.chamada.chamando)).toBeVisible();
  await expect(janela(page).getByText(j.chamada.gravando)).toBeVisible({ timeout: 8_000 });
  await janela(page).getByRole("button", { name: j.chamada.desligar }).click();
  await janela(page).getByRole("button", { name: j.fim.concluir }).click();
  await expect(janela(page).getByText(j.fim.avisoConcluir)).toBeVisible();
  await janela(page).getByRole("button", { name: j.fim.fechar, exact: true }).click();
  await expect(janela(page)).toHaveCount(0);

  // Navegação no cliente: a ligação fica só na memória da sessão (sem banco).
  await page.getByRole("link", { name: t.titulo, exact: true }).click();
  await page.getByRole("tab", { name: new RegExp(t.abas.chamadas) }).click();
  await expect(page.getByRole("table", { name: t.abas.chamadas }).getByText("6130334098").first()).toBeVisible();
});

test("Telefonia em 390px: aba Ramais ativa fica visível na faixa de abas", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepararFrontendV2(page, { features: ["telefonia"] });
  await comoGestor(page);
  await page.goto("/telefonia?aba=ramais");
  const aba = page.getByRole("tab", { name: new RegExp(t.abas.ramais) });
  await expect(aba).toHaveAttribute("aria-selected", "true");
  // 0,99: a borda da aba cai em fração de pixel no Chromium (0,998 medido com a aba inteira à vista).
  await expect(aba).toBeInViewport({ ratio: 0.99 });
  await page.screenshot({ path: `${pasta}/ramais-aba-ativa-claro-390.png` });
});
