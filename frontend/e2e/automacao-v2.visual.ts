import { expect, test, type Page } from "@playwright/test";
import { parametrosFixture, prepararAutomacaoV2, type OpcoesAutomacao } from "./fixtures/automacao-v2";
import { contrasteInsuficiente } from "./fixtures/contraste";

// E250: capturas das abas no desenho do mockup. As da E248 ficam como registro da tela anterior.
const pasta = "../docs/automacao/capturas/e250";
const usuarioId = "a0000000-0000-4000-8000-000000000001";
const abas = [
  "personalidade", "conhecimento", "distribuicao", "geral",
  "sistema", "envio", "followUp", "fidelizacao", "avancado",
];

/** As duas chaves da triagem andam juntas; a regra do indisponível só aparece com a lista aberta a todos. */
const comLista = parametrosFixture.map((item) => ({
  ...item,
  ...(["transferencia.por_lista", "ia.distribuicao.por_botoes"].includes(item.chave) && { valor: "true" }),
  ...(item.chave === "ia.distribuicao.lista.so_disponiveis" && { valor: "false" }),
}));

async function abrir(page: Page, aba: string, tema: "claro" | "escuro" = "claro", opcoes: OpcoesAutomacao = {}) {
  await page.addInitScript(([chave, valor]) => window.localStorage.setItem(chave, valor),
    [`synapse:aparencia:${usuarioId}:tema`, tema] as const);
  const fixture = await prepararAutomacaoV2(page, opcoes);
  await page.goto(`/automacao?aba=${aba}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Carregando", { exact: false })).toHaveCount(0);
  await page.addStyleTag({ content: "nextjs-portal{display:none}" });
  await page.waitForTimeout(900);
  return fixture;
}

/** A tela rola por dentro: cresce a janela até o conteúdo da aba caber na captura. */
async function caberNaJanela(page: Page, largura: number, alturaMinima: number) {
  const sobra = await page.evaluate(() => Math.max(0, ...[document.documentElement, ...document.querySelectorAll<HTMLElement>("body, body *")]
    .filter((el) => el === document.documentElement || ["auto", "scroll"].includes(getComputedStyle(el).overflowY))
    .map((el) => el.scrollHeight - el.clientHeight)));
  await page.setViewportSize({ width: largura, height: alturaMinima + sobra });
  await page.waitForTimeout(300);
}

for (const aba of abas) {
  test(`depois: ${aba}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const fixture = await abrir(page, aba);
    await caberNaJanela(page, 1440, 900);
    await page.screenshot({ path: `${pasta}/depois-${aba}.png`, animations: "disabled" });
    expect.soft(await contrasteInsuficiente(page), "contraste no tema claro").toEqual([]);
    expect(fixture.escritas).toEqual([]);
  });

  test(`escuro: ${aba}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await abrir(page, aba, "escuro");
    await expect(page.locator("html")).toHaveClass(/dark/);
    if (aba === "conhecimento" || aba === "sistema") {
      await caberNaJanela(page, 1440, 900);
      await page.screenshot({ path: `${pasta}/escuro-${aba}.png`, animations: "disabled" });
    }
    expect(await contrasteInsuficiente(page), "contraste no tema escuro").toEqual([]);
  });

  test(`celular: ${aba}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await abrir(page, aba);
    const estouro = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-layout='v2'] section, [data-layout='v2'] article, [data-layout='v2'] fieldset")]
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 1)
      .map((el) => el.className));
    expect(estouro, "cartão mais largo que a tela").toEqual([]);
    if (aba === "conhecimento" || aba === "sistema") {
      // O menu ocupa a primeira tela; a captura é do conteúdo, rolado como no aparelho.
      await page.getByRole("heading", { level: 1 }).evaluate((el) => el.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `${pasta}/celular-${aba}.png`, animations: "disabled" });
      // O fim da aba precisa ser alcançável rolando, acima da barra inferior.
      const fim = page.getByText("Detalhes técnicos").last();
      await fim.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await expect(fim).toBeInViewport({ ratio: 1 });
      await fim.click();
    }
  });
}

// Mesma janela do mockup, para comparar lado a lado.
for (const aba of ["personalidade", "conhecimento", "distribuicao", "sistema"]) {
  test(`mockup: ${aba}`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await abrir(page, aba);
    await page.screenshot({ path: `${pasta}/1920-${aba}.png`, animations: "disabled" });
  });
}

for (const tema of ["claro", "escuro"] as const) {
  test(`distribuicao por lista, ${tema}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await abrir(page, "distribuicao", tema, { parametros: comLista });
    await expect(page.getByText("Escolha do cliente")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Como escolher quem recebe" })).toHaveCount(0);
    await caberNaJanela(page, 1440, 900);
    await page.screenshot({ path: `${pasta}/${tema === "claro" ? "depois" : "escuro"}-distribuicao-lista.png`, animations: "disabled" });
    expect(await contrasteInsuficiente(page)).toEqual([]);
  });
}

test("trocar a triagem grava as duas chaves e nada mais", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const fixture = await abrir(page, "distribuicao");
  await page.getByText("Lista de atendentes", { exact: true }).click();
  await expect(page.getByRole("heading", { name: "Opções da lista" })).toBeVisible();
  await expect.poll(() => fixture.escritas).toEqual([
    { chave: "transferencia.por_lista", valor: "true" },
    { chave: "ia.distribuicao.por_botoes", valor: "true" },
  ]);
});

for (const tema of ["claro", "escuro"] as const) {
  test(`planilha editada pelo teclado grava o array inteiro, ${tema}`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const fixture = await abrir(page, "conhecimento", tema);
    const planilha = page.getByRole("table");
    await planilha.getByRole("button", { name: /^Pergunta ou assunto, linha 1:/ }).click();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Control+A");
    await page.keyboard.type("Entregamos no mesmo dia.");
    await page.screenshot({ path: `${pasta}/${tema === "claro" ? "1920" : "escuro"}-conhecimento-edicao.png`, animations: "disabled" });
    await page.keyboard.press("Escape");
    await expect(planilha.getByRole("button", { name: /^Resposta que a IA usa, linha 1:/ })).toBeFocused();
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText("Alterações salvas")).toBeVisible();
    expect(fixture.escritas).toHaveLength(1);
    const gravado = JSON.parse(fixture.escritas[0].valor) as { categoria?: string; resposta: string }[];
    expect(gravado).toHaveLength(9);
    expect(gravado[0]).toMatchObject({ categoria: "entrega", resposta: "Entregamos no mesmo dia." });
  });
}

test("linha nova aparece na tela com a célula em edição", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 700 });
  await abrir(page, "conhecimento");
  await page.getByRole("button", { name: "Nova linha" }).click();
  const celula = page.getByRole("table").getByRole("textbox");
  await expect(celula).toBeFocused();
  await expect(celula).toBeInViewport({ ratio: 0.9 });
});
