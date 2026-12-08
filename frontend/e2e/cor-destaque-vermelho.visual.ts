import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prepararFrontendV2, temaFixture } from "./fixtures/frontend-v2";

// E240: cor de destaque "Vermelho" vinda do tema C, em navegador real, claro e escuro. Dados sintéticos.
const textos = JSON.parse(readFileSync(resolve("../backend/crm-app/src/main/resources/textos.json"), "utf8"));
const temaC = JSON.parse(readFileSync(resolve("../docker/provisionamento/instancias/disbrel/tema-c-vermelho-8e0000.json"), "utf8"));
const pasta = "../docs/evidencias/e240-cor-destaque-vermelho";
const usuarioId = "a0000000-0000-4000-8000-000000000001";
// A logo da instância não está no repositório: um quadrado neutro ocupa o lugar dela.
const logoSintetica = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><rect width="44" height="44" rx="12" fill="#ffffff"/></svg>';

async function preparar(page: Page, tema: Record<string, unknown>, modo: "claro" | "escuro") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepararFrontendV2(page, { features: ["atendimentos_layout_v2"], tema });
  await page.route("**/api/v1/config/logo", (rota) => rota.fulfill({ contentType: "image/svg+xml", body: logoSintetica }));
  // A tela de Configurações lê o perfil completo, que a fixture compartilhada não traz.
  await page.route("**/api/v1/me", (rota) => rota.fulfill({ json: {
    id: usuarioId, nome: "Pessoa de teste", email: "pessoa@exemplo.test", telefone: null, cargo: null,
    fotoUrl: null, papel: "ATENDENTE", presenca: "ONLINE", usuarioTeste: false,
  } }));
  // Só o modo claro/escuro é escolhido; a cor fica para o padrão do tema. O observador registra todo
  // valor que o <html> receber desde o primeiro script, para pegar um "pisca azul".
  await page.addInitScript(([chave, valor]) => {
    window.localStorage.setItem(chave, valor);
    const vistos: string[] = [];
    Object.assign(window, { coresVistas: vistos });
    new MutationObserver(() => {
      const cor = document.documentElement?.getAttribute("data-cor-destaque");
      if (cor && vistos.at(-1) !== cor) vistos.push(cor);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-cor-destaque"] });
  }, [`synapse:aparencia:${usuarioId}:tema`, modo] as const);
}

const variavel = (page: Page, nome: string) =>
  page.evaluate((v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim().toLowerCase(), nome);
const coresVistas = (page: Page) => page.evaluate(() => (window as unknown as { coresVistas: string[] }).coresVistas);

// O selo de desenvolvimento do Next não faz parte do produto: fica fora das capturas.
async function capturar(page: Page, nome: string) {
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.mouse.move(900, 450);
  await page.screenshot({ path: `${pasta}/${nome}-1440x900.png` });
}

async function abrirAparencia(page: Page) {
  await page.goto("/configuracoes");
  await page.getByRole("navigation", { name: textos.configuracoes.secoes })
    .getByRole("button", { name: textos.configuracoes.abaInterface }).click();
  await expect(page.getByRole("group", { name: textos.configuracoes.aparencia.cor })).toBeVisible();
}

for (const modo of ["claro", "escuro"] as const) {
  const preenchimento = modo === "claro" ? "#8e0000" : "#d83535";

  test(`vermelho do tema na tela de Aparência (${modo})`, async ({ page }) => {
    mkdirSync(resolve(pasta), { recursive: true });
    await preparar(page, temaC, modo);
    await abrirAparencia(page);

    const vermelho = page.getByRole("button", { name: textos.configuracoes.aparencia.cores.vermelho, exact: true });
    await expect(vermelho).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("html")).toHaveAttribute("data-cor-destaque", "vermelho");
    expect(await variavel(page, "--primary")).toBe(preenchimento);
    expect(await variavel(page, "--primary-texto")).toBe(modo === "claro" ? "" : "#ff8a80");
    expect(await coresVistas(page)).toEqual(["vermelho"]);
    await capturar(page, `aparencia-${modo}`);
  });

  test(`vermelho em Atendimentos V2 (${modo})`, async ({ page }) => {
    mkdirSync(resolve(pasta), { recursive: true });
    await preparar(page, temaC, modo);
    await page.goto("/atendimentos");
    await page.getByText("Contato de verificação 1", { exact: true }).first().click();
    await expect(page.getByText("Mensagem sintética para verificar o histórico.").first()).toBeVisible();

    expect(await variavel(page, "--primary")).toBe(preenchimento);
    expect(await coresVistas(page)).toEqual(["vermelho"]);
    await capturar(page, `atendimentos-v2-${modo}`);
  });
}

test("tema sem o token continua em azul, com o --primary do próprio tema", async ({ page }) => {
  await preparar(page, temaFixture, "claro");
  await abrirAparencia(page);

  await expect(page.locator("html")).toHaveAttribute("data-cor-destaque", "azul");
  expect(await variavel(page, "--primary")).toBe(String(temaFixture.corPrimaria).toLowerCase());
  expect(await coresVistas(page)).toEqual(["azul"]);
});
