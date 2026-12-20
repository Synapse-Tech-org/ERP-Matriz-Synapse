import { expect, test, type Page } from "@playwright/test";
import { prepararAutomacaoV2 } from "./fixtures/automacao-v2";
import { contrasteInsuficiente } from "./fixtures/contraste";
import { prepararProdutos, type OpcoesProdutos } from "./fixtures/produtos";

// E258: aba Produtos da automação. As capturas da Base de conhecimento saem no mesmo tamanho, para comparar.
const pasta = "../docs/automacao/capturas/e258";
const usuarioId = "a0000000-0000-4000-8000-000000000001";
const DIALOGO = "[role='dialog']";

type Tema = "claro" | "escuro";

async function abrir(page: Page, aba: "produtos" | "conhecimento", tema: Tema = "claro", opcoes: OpcoesProdutos & { podeEditar?: boolean } = {}) {
  await page.addInitScript(([chave, valor]) => window.localStorage.setItem(chave, valor),
    [`synapse:aparencia:${usuarioId}:tema`, tema] as const);
  await prepararAutomacaoV2(page, { features: ["gestao_layout_v2", "automacao_produtos"], podeEditar: opcoes.podeEditar });
  const capacidades = ["automacao.ver", "clientes.acessar", "equipe.ver",
    ...(opcoes.podeEditar === false ? [] : ["automacao.editar_parametros", "automacao.regras", "automacao.produtos"])];
  await page.route("**/api/v1/gestao/permissoes/minhas", (rota) => rota.fulfill({ json: {
    usuarioId, papel: "ADMINISTRADOR", revisao: "fixture", acessaGestao: true,
    capacidades: Object.fromEntries(capacidades.map((chave) => [chave, { permitido: true, motivo: "PERMITIDO", alcance: "TODOS" }])),
  } }));
  const fixture = await prepararProdutos(page, opcoes);
  await page.goto(`/automacao?aba=${aba}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Carregando", { exact: false })).toHaveCount(0);
  await page.addStyleTag({ content: "nextjs-portal{display:none}" });
  await page.waitForTimeout(900);
  return fixture;
}

const tabela = (page: Page) => page.getByRole("table", { name: "Catálogo de produtos" });

for (const [nome, largura, altura, tema] of [
  ["claro-1440", 1440, 900, "claro"],
  ["escuro-1440", 1440, 900, "escuro"],
  ["1920", 1920, 1080, "claro"],
  ["celular-390", 390, 844, "claro"],
] as const) {
  test(`produtos ${nome}`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: altura });
    const fixture = await abrir(page, "produtos", tema);
    await expect(tabela(page).getByRole("row").nth(1)).toBeVisible();
    await expect(page.getByText("64 produtos", { exact: false })).toBeVisible();
    if (largura === 390) await page.getByRole("heading", { level: 1 }).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: `${pasta}/produtos-${nome}.png`, animations: "disabled" });
    expect(await contrasteInsuficiente(page), `contraste ${nome}`).toEqual([]);
    expect(fixture.escritas).toEqual([]);
    const estouro = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(estouro, "a página não rola de lado; só a tabela").toBeLessThanOrEqual(1);
  });

  test(`base de conhecimento ${nome}`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: altura });
    await abrir(page, "conhecimento", tema);
    if (largura === 390) await page.getByRole("heading", { level: 1 }).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await page.screenshot({ path: `${pasta}/conhecimento-${nome}.png`, animations: "disabled" });
  });
}

test("menu: Produtos logo depois da Base de conhecimento", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir(page, "produtos");
  const grupo = page.getByRole("group", { name: "Assistente de IA" });
  const nomes = await grupo.getByRole("button").allTextContents();
  expect(nomes.findIndex((texto) => texto.includes("Produtos"))).toBe(nomes.findIndex((texto) => texto.includes("Base de conhecimento")) + 1);
  await expect(grupo.getByRole("button", { name: "Produtos" })).toHaveAttribute("aria-current", /page|true/);
});

test("rolar a tabela traz a página seguinte pelo cursor", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir(page, "produtos");
  const pedidos: string[] = [];
  page.on("request", (pedido) => { if (pedido.url().includes("/automacao/produtos?")) pedidos.push(pedido.url()); });
  await tabela(page).evaluate((el) => el.parentElement!.scrollTo({ top: el.scrollHeight }));
  await expect.poll(() => pedidos.some((url) => url.includes("cursor=50"))).toBe(true);
  await tabela(page).evaluate((el) => el.parentElement!.scrollTo({ top: el.scrollHeight }));
  await expect(tabela(page).getByRole("button", { name: /^Nome de Banner lona 1 x 2 m · modelo 6/ })).toBeVisible();
});

for (const tema of ["claro", "escuro"] as const) {
  test(`edição pelo teclado grava a linha com a versão, ${tema}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const fixture = await abrir(page, "produtos", tema);
    await tabela(page).getByRole("button", { name: /^Preço de Adesivo para vitrine:/ }).click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("4990");
    await page.screenshot({ path: `${pasta}/produtos-edicao-${tema}.png`, animations: "disabled" });
    await page.keyboard.press("Tab");
    await expect(page.getByRole("combobox", { name: "Categoria, Adesivo para vitrine", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect.poll(() => fixture.escritas.length).toBe(1);
    expect(fixture.escritas[0]).toMatchObject({ metodo: "PUT", caminho: "/p011", corpo: { versao: 1, valores: { preco: 49.9 } } });
    await expect(tabela(page).getByText("Salvo")).toBeVisible();
    expect(await contrasteInsuficiente(page)).toEqual([]);
  });
}

test("conflito de versão oferece Recarregar e Manter o meu", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir(page, "produtos", "claro", { conflito: true });
  await page.getByRole("switch", { name: "Camiseta algodão básica ativo" }).click();
  const aviso = page.getByRole("alert").filter({ hasText: "Alguém alterou Camiseta algodão básica." });
  await expect(aviso.getByRole("button", { name: "Recarregar" })).toBeVisible();
  await expect(aviso.getByRole("button", { name: "Manter o meu" })).toBeVisible();
  await page.screenshot({ path: `${pasta}/produtos-conflito.png`, animations: "disabled" });
  await aviso.getByRole("button", { name: "Recarregar" }).click();
  await expect(tabela(page).getByRole("button", { name: /^Nome de Camiseta algodão básica \(revisado\)/ })).toBeVisible();
});

for (const tema of ["claro", "escuro"] as const) {
  test(`painel de colunas, ${tema}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await abrir(page, "produtos", tema);
    await page.getByRole("button", { name: "Colunas", exact: true }).click();
    const painel = page.getByRole("dialog", { name: "Colunas" });
    await expect(painel.getByRole("region", { name: "Desativadas" })).toContainText("Fornecedor");
    await painel.getByRole("button", { name: "Editar Categoria" }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${pasta}/colunas-${tema}.png`, animations: "disabled" });
    expect(await contrasteInsuficiente(page, DIALOGO), "contraste do painel").toEqual([]);
  });
}

test("painel de foto com a foto ampliada", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir(page, "produtos");
  await tabela(page).getByRole("button", { name: "Foto de Camiseta algodão básica", exact: true }).click();
  const painel = page.getByRole("dialog", { name: "Foto de Camiseta algodão básica" });
  await expect(painel.getByRole("img", { name: "Foto de Camiseta algodão básica" })).toBeVisible();
  await expect(painel.getByRole("button", { name: "Trocar foto" })).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${pasta}/foto.png`, animations: "disabled" });
  expect(await contrasteInsuficiente(page, DIALOGO)).toEqual([]);
});

test("importação: mapeamento com sugestão e criar coluna", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir(page, "produtos");
  await page.getByRole("button", { name: "Importar", exact: true }).click();
  const painel = page.getByRole("dialog", { name: "Importar planilha" });
  await painel.getByRole("textbox", { name: "Link da planilha" }).fill("https://exemplo.com/planilha");
  await expect(painel.getByText("Use o link de uma planilha do Google Sheets", { exact: false })).toBeVisible();
  await page.screenshot({ path: `${pasta}/importar-arquivo.png`, animations: "disabled" });
  await painel.getByRole("textbox", { name: "Link da planilha" }).fill("");
  await painel.locator("input[type=file]").setInputFiles({ name: "catalogo.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: Buffer.from("x") });
  await painel.getByRole("button", { name: "Continuar" }).click();
  await expect(painel.getByRole("table", { name: "Colunas" })).toBeVisible();
  await expect(painel.getByText("Sugerida")).toHaveCount(4);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${pasta}/importar-mapeamento.png`, animations: "disabled" });
  expect(await contrasteInsuficiente(page, DIALOGO)).toEqual([]);
});

test("importação ativa: aviso no topo e acompanhamento", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir(page, "produtos", "claro", { importacaoAtiva: true });
  await expect(page.getByText("Importação em andamento: 480 de 1.200 linhas.")).toBeVisible();
  await page.getByRole("button", { name: "Acompanhar" }).click();
  const painel = page.getByRole("dialog", { name: "Importar planilha" });
  await expect(painel.getByRole("progressbar", { name: "Progresso da importação" })).toHaveAttribute("aria-valuenow", "40");
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${pasta}/importar-progresso.png`, animations: "disabled" });
  expect(await contrasteInsuficiente(page, DIALOGO)).toEqual([]);
});

test("celular: painel em tela cheia", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await abrir(page, "produtos");
  await page.getByRole("button", { name: "Colunas", exact: true }).click();
  const painel = page.getByRole("dialog", { name: "Colunas" });
  await expect(painel).toBeVisible();
  const caixa = await painel.boundingBox();
  expect(caixa?.width).toBeGreaterThanOrEqual(388);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${pasta}/celular-390-colunas.png`, animations: "disabled" });
});

for (const tema of ["claro", "escuro"] as const) {
  test(`catálogo vazio, ${tema}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await abrir(page, "produtos", tema, { produtos: [] });
    await expect(page.getByText("Cadastre os produtos que a IA pode oferecer")).toBeVisible();
    await page.screenshot({ path: `${pasta}/vazio-${tema}.png`, animations: "disabled" });
    expect(await contrasteInsuficiente(page)).toEqual([]);
  });
}

test("erro ao carregar é o erro real, com tentar de novo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir(page, "produtos", "claro", { falharLista: true });
  await expect(page.getByText("Não foi possível carregar o catálogo.")).toBeVisible();
  await expect(page.getByRole("button", { name: /tentar/i })).toBeVisible();
  await page.screenshot({ path: `${pasta}/erro.png`, animations: "disabled" });
});

test("só leitura: sem ações de edição", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await abrir(page, "produtos", "claro", { podeEditar: false });
  await expect(page.getByText("Você pode consultar o catálogo, mas não alterar.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Adicionar produto" })).toHaveCount(0);
  await page.screenshot({ path: `${pasta}/somente-leitura.png`, animations: "disabled" });
  expect(await contrasteInsuficiente(page)).toEqual([]);
});
