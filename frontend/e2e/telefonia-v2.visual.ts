import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prepararFrontendV2 } from "./fixtures/frontend-v2";

const textos = JSON.parse(readFileSync(resolve("../backend/crm-app/src/main/resources/textos.json"), "utf8"));
const t = textos.telefonia;
const pasta = "../docs/telefonia/capturas";
const usuarioId = "a0000000-0000-4000-8000-000000000001";

/** Mesmo token sem assinatura da fixture, com papel de gestão (quem ouve gravações). */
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

async function semRolagemHorizontal(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

test("flag desligada: sem item no menu e /telefonia não abre", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const fixture = await prepararFrontendV2(page, { features: [] });
  await page.goto("/telefonia");
  await expect(page.getByRole("heading", { name: t.indisponivel.titulo })).toBeVisible();
  await expect(page.getByRole("link", { name: t.titulo, exact: true })).toHaveCount(0);
  await expect(page.getByText(t.demonstracao.titulo)).toHaveCount(0);
  expect(fixture.desconhecidas).toEqual([]);
});

for (const tema of ["claro", "escuro"] as const) {
  for (const [largura, altura] of [[1440, 900], [390, 844]] as const) {
    test(`Telefonia ${tema} em ${largura}px`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      await noTema(page, tema);
      const fixture = await prepararFrontendV2(page, { features: ["telefonia"] });
      await comoGestor(page);
      const erros: string[] = [];
      page.on("pageerror", (erro) => erros.push(erro.message));

      await page.goto("/telefonia");
      await expect(page.getByText(t.demonstracao.titulo)).toBeVisible();
      await expect(page.getByText(t.cartoes.ligacoes, { exact: true })).toBeVisible();
      await page.waitForLoadState("networkidle");
      await semRolagemHorizontal(page);
      await page.screenshot({ path: `${pasta}/visao-geral-${tema}-${largura}.png` });
      const corpo = page.locator("[data-layout='v2'] > div").last();
      await corpo.evaluate((elemento) => { elemento.scrollTop = elemento.scrollHeight; });
      await page.screenshot({ path: `${pasta}/visao-geral-fim-${tema}-${largura}.png` });

      await page.getByRole("tab", { name: new RegExp(t.abas.chamadas) }).click();
      await expect(page.getByRole("table", { name: t.abas.chamadas })).toBeVisible();
      await semRolagemHorizontal(page);
      await page.screenshot({ path: `${pasta}/chamadas-${tema}-${largura}.png` });
      await page.getByRole("button", { name: /Abrir detalhes da ligação/ }).first().click();
      await expect(page.getByText(t.detalhe.caminho, { exact: true })).toBeVisible();
      await page.screenshot({ path: `${pasta}/drawer-${tema}-${largura}.png` });
      await page.keyboard.press("Escape");

      await page.getByRole("tab", { name: new RegExp(t.abas.ramais) }).click();
      await expect(page.getByText(t.ramais.gruposTitulo, { exact: true })).toBeVisible();
      await semRolagemHorizontal(page);
      await page.screenshot({ path: `${pasta}/ramais-${tema}-${largura}.png` });

      expect(fixture.desconhecidas).toEqual([]);
      expect(erros).toEqual([]);
    });
  }
}

test("card Perdidas leva ao log filtrado e o período abre o calendário de dois meses", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepararFrontendV2(page, { features: ["telefonia"] });
  await page.goto("/telefonia");
  await page.getByTitle(t.cartoes.perdidasAcao).click();
  await expect(page).toHaveURL(/aba=chamadas/);
  await expect(page).toHaveURL(/status=perdidas/);
  await expect(page.getByRole("button", { name: new RegExp(`^${t.chamadas.perdidas}`) })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: t.periodo.personalizado, exact: true }).click();
  await expect(page.getByRole("button", { name: t.periodo.aplicar })).toBeDisabled();
  await expect(page.locator("[data-slot='popover-content']")).toHaveCSS("opacity", "1");
  await page.screenshot({ path: `${pasta}/periodo-claro-1440.png` });
});
