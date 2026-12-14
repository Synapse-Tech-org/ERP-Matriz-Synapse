import { expect, test, type Page } from "@playwright/test";

import { GESTOR_ID, prepararEquipeV2, SETOR_VENDAS_ID } from "./fixtures/equipe-v2";
import { prepararFrontendV2 } from "./fixtures/frontend-v2";

// E249: as `antes-*.png` da mesma pasta vieram do código anterior à mudança.
const pasta = "../docs/equipe/capturas/e249";
const DESKTOP = { width: 1440, height: 900 };
const CELULAR = { width: 390, height: 844 };
const AVISO_SEM_SETOR = "Usuário criado, mas não foi possível definir o setor. Ajuste na lista da equipe.";

type Tema = "claro" | "escuro";

async function abrirEquipe(page: Page, tema: Tema = "claro", opcoes: Parameters<typeof prepararEquipeV2>[1] = {}) {
  await page.addInitScript(([chave, valor]) => window.localStorage.setItem(chave, valor),
    [`synapse:aparencia:${GESTOR_ID}:tema`, tema] as const);
  const fixture = await prepararEquipeV2(page, opcoes);
  await page.goto("/gestao?aba=equipe");
  await expect(page.getByRole("region", { name: "Setores" })).toBeVisible();
  await page.addStyleTag({ content: "nextjs-portal{display:none}" });
  await page.waitForTimeout(900);
  return fixture;
}

async function abrirNovoUsuario(page: Page) {
  await page.getByRole("button", { name: "Novo usuário" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
}

async function preencherNovoUsuario(page: Page) {
  await page.getByLabel("Nome", { exact: true }).fill("Bia Nova");
  await page.getByLabel("E-mail", { exact: true }).fill("bia@example.invalid");
  await page.getByLabel("Senha inicial").fill("sintetica-123");
}

async function escolherVendas(page: Page) {
  await page.getByRole("dialog").getByRole("combobox", { name: "Setor" }).click();
  await expect(page.getByRole("option", { name: "Cobrança" })).toHaveCount(0);
  await page.getByRole("option", { name: "Vendas" }).click();
}

const fotografar = (page: Page, nome: string) => page.screenshot({ path: `${pasta}/${nome}.png`, animations: "disabled" });

/** Textos dentro de `seletor` com contraste abaixo de 4,5:1. Controles desativados ficam de fora (WCAG 1.4.3). */
async function contrasteInsuficiente(page: Page, seletor: string) {
  return page.locator(seletor).evaluate((raiz) => {
    const tela = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
    const rgba = (cor: string) => {
      tela.clearRect(0, 0, 1, 1);
      tela.fillStyle = cor;
      tela.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = tela.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const sobre = (frente: number[], fundo: number[]) => [0, 1, 2].map((i) => frente[i] * frente[3] + fundo[i] * (1 - frente[3]));
    const luz = (cor: number[]) => {
      const [r, g, b] = cor.map((c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const falhas: string[] = [];
    for (const el of [raiz, ...raiz.querySelectorAll("*")]) {
      if (el.closest("[disabled], :disabled, [data-disabled], [aria-hidden='true'], svg")) continue;
      const texto = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join("").trim();
      if (!texto || !el.getClientRects().length) continue;
      const cadeia: Element[] = [];
      for (let no: Element | null = el; no; no = no.parentElement) cadeia.unshift(no);
      const fundo = cadeia.reduce((base, no) => sobre(rgba(getComputedStyle(no).backgroundColor), base), [255, 255, 255]);
      const [a, b] = [luz(sobre(rgba(getComputedStyle(el).color), fundo)), luz(fundo)].sort((x, y) => y - x);
      const razao = (a + 0.05) / (b + 0.05);
      if (razao < 4.5) falhas.push(`${razao.toFixed(2)} ${texto.slice(0, 50)}`);
    }
    return falhas;
  });
}

for (const tema of ["claro", "escuro"] as const) {
  test(`Equipe ${tema}: setores no fim, com contraste`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1380 });
    await abrirEquipe(page, tema);
    const painel = page.getByRole("region", { name: "Setores" });
    const lista = await page.getByRole("table").boundingBox();
    expect((await painel.boundingBox())!.y).toBeGreaterThan(lista!.y + lista!.height - 1);
    expect(await contrasteInsuficiente(page, 'section[aria-label="Setores"]')).toEqual([]);
    await fotografar(page, `depois-equipe${tema === "escuro" ? "-escuro" : ""}`);
  });

  test(`Novo usuário ${tema}: ordem dos campos e contraste`, async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await abrirEquipe(page, tema);
    await abrirNovoUsuario(page);
    expect(await contrasteInsuficiente(page, '[role="dialog"]')).toEqual([]);
    await fotografar(page, `depois-novo-usuario${tema === "escuro" ? "-escuro" : ""}`);
  });
}

test("Novo usuário em 390x844: rola por dentro e mantém os botões à vista", async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await abrirEquipe(page);
  await abrirNovoUsuario(page);
  await preencherNovoUsuario(page);
  await escolherVendas(page);
  const criar = page.getByRole("button", { name: "Criar usuário" });
  const antes = await criar.boundingBox();
  expect(antes!.y + antes!.height).toBeLessThanOrEqual(CELULAR.height);
  await fotografar(page, "depois-novo-usuario-390");
  await page.getByText("Novos usuários entram fora do rodízio").scrollIntoViewIfNeeded();
  expect(await criar.boundingBox()).toEqual(antes);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
});

test("painel de setores em 390px não vaza na horizontal", async ({ page }) => {
  await page.setViewportSize(CELULAR);
  await abrirEquipe(page);
  await page.getByRole("button", { name: "Renomear Vendas" }).click();
  await page.waitForTimeout(300);
  await fotografar(page, "depois-setores-390");
  const painel = page.getByRole("region", { name: "Setores" });
  expect(await painel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
});

test("validação aparece no campo", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await abrirEquipe(page);
  await abrirNovoUsuario(page);
  await page.getByLabel("E-mail", { exact: true }).fill("bia");
  await page.getByLabel("Senha inicial").fill("curta");
  await page.getByLabel("Nome", { exact: true }).fill("Bia Nova");
  await expect(page.getByRole("button", { name: "Criar usuário" })).toBeDisabled();
  expect(await contrasteInsuficiente(page, '[role="dialog"]')).toEqual([]);
  await fotografar(page, "depois-novo-usuario-validacao");
});

test("cria e depois atribui o setor", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  const { gravacoes } = await abrirEquipe(page);
  await abrirNovoUsuario(page);
  await preencherNovoUsuario(page);
  await escolherVendas(page);
  await page.getByRole("button", { name: "Criar usuário" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Bia Nova")).toBeVisible();
  expect(gravacoes.map(({ rota }) => rota)).toEqual(["POST usuarios", "PUT setor"]);
  expect(gravacoes[1].corpo).toEqual({ setorId: SETOR_VENDAS_ID });
  await expect(page.getByText(AVISO_SEM_SETOR)).toHaveCount(0);
});

test("falha só na atribuição mantém o usuário e avisa", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await abrirEquipe(page, "claro", { atribuicaoFalha: true });
  await abrirNovoUsuario(page);
  await preencherNovoUsuario(page);
  await escolherVendas(page);
  await page.getByRole("button", { name: "Criar usuário" }).click();
  await expect(page.getByText(AVISO_SEM_SETOR)).toBeVisible();
  await expect(page.getByText("Bia Nova")).toBeVisible();
  await fotografar(page, "depois-aviso-setor");
});

test("sem setor ativo, o link leva ao campo de criar setor", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await abrirEquipe(page, "claro", { visao: { setores: [], atribuicoes: [] } });
  await abrirNovoUsuario(page);
  await fotografar(page, "depois-novo-usuario-sem-setor");
  await page.getByRole("button", { name: "Criar setor na aba Equipe" }).click();
  await expect(page.getByLabel("Nome do setor")).toBeFocused();
  await expect(page.getByLabel("Nome do setor")).toBeInViewport();
  await page.waitForTimeout(300);
  await fotografar(page, "depois-setores-vazio");
});

test("login: caixa marcada, com ajuda, e a escolha sobrevive ao recarregar", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await prepararFrontendV2(page);
  await page.context().clearCookies();
  await page.route("**/api/auth/refresh", (rota) => rota.fulfill({ status: 401, json: {} }));
  const erros: string[] = [];
  page.on("console", (mensagem) => { if (/hydrat/i.test(mensagem.text())) erros.push(mensagem.text()); });
  await page.goto("/login");
  const caixa = page.getByLabel("Manter sessão ativa neste dispositivo");
  await expect(caixa).toBeChecked();
  await page.addStyleTag({ content: "nextjs-portal{display:none}" });
  await page.waitForTimeout(900);
  await fotografar(page, "depois-login");
  await caixa.uncheck();
  await page.reload();
  await expect(caixa).not.toBeChecked();
  expect(erros).toEqual([]);
});
