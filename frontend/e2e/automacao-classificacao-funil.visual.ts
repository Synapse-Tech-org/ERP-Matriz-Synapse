import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prepararFrontendV2 } from "./fixtures/frontend-v2";

// E237: card "Classificação do funil" na aba Geral da Automação, com dados sintéticos.
const textos = JSON.parse(readFileSync(resolve("../backend/crm-app/src/main/resources/textos.json"), "utf8"));
const t = textos.automacao.classificacaoFunil;
const pasta = "../docs/automacao/capturas";
const usuarioId = "a0000000-0000-4000-8000-000000000001";
const instante = "2026-12-06T00:00:00Z";

const parametro = (chave: string, valor: string, tipo: string, extra: Record<string, unknown> = {}) => ({
  chave, valor, tipo, unidade: null, valorMin: null, valorMax: null, descricao: null, atualizadoEm: instante, ...extra,
});

async function prepararAutomacao(page: Page, ligada: boolean) {
  const fixture = await prepararFrontendV2(page, { features: ["gestao_layout_v2"] });
  const parametros = [
    parametro("automacao.habilitada", "true", "BOOLEAN", { descricao: "Chave geral da automação." }),
    parametro("funil.classificacao.habilitada", String(ligada), "BOOLEAN"),
    parametro("funil.classificacao.inatividade_minutos", "5", "INT", { unidade: "minutos", valorMin: 1, valorMax: 1440 }),
  ];
  const etapas = [
    { id: "e1", nome: "Novo contato", ordem: 1, corVisual: null, resultado: "EM_ANDAMENTO", descricao: null },
    { id: "e2", nome: "Negociação", ordem: 2, corVisual: null, resultado: "EM_ANDAMENTO", descricao: "Cliente pediu orçamento e está comparando preços." },
    { id: "e3", nome: "Fechado", ordem: 3, corVisual: null, resultado: "GANHO", descricao: null },
  ];
  const escritas: { url: string; corpo: unknown }[] = [];
  await page.route("**/api/auth/refresh", (rota) => rota.fulfill({
    json: { accessToken: ["fixture", Buffer.from(JSON.stringify({ sub: usuarioId, papel: "GESTOR" })).toString("base64url"), "unsigned"].join("."), expiraEmSegundos: 3600 },
  }));
  await page.route("**/api/v1/gestao/permissoes/minhas", (rota) => rota.fulfill({ json: {
    usuarioId, papel: "GESTOR", revisao: 1, acessaGestao: true,
    capacidades: Object.fromEntries(["automacao.ver", "automacao.editar_parametros"].map((chave) => [chave, { permitido: true, motivo: "PERMITIDO", alcance: "TODOS" }])),
  } }));
  await page.route("**/api/v1/automacao/config", (rota) => rota.fulfill({ json: parametros }));
  await page.route("**/api/v1/automacao/config/recursos-ia", (rota) => rota.fulfill({ json: {
    resumo: { ativo: false, gatilho: "AO_FINALIZAR", quantidadeMensagens: 10 }, preenchimentoAutomatico: false,
  } }));
  await page.route("**/api/v1/etapas**", async (rota) => {
    if (rota.request().method() === "PUT") {
      escritas.push({ url: rota.request().url(), corpo: rota.request().postDataJSON() });
      await rota.fulfill({ json: { ...etapas[0], ...rota.request().postDataJSON() } });
      return;
    }
    await rota.fulfill({ json: etapas });
  });
  return { ...fixture, escritas };
}

const card = (page: Page) => page.getByRole("region", { name: t.titulo });

for (const ligada of [false, true]) {
  test(`Classificação do funil ${ligada ? "ligada" : "desligada"} na aba Geral`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 1400 });
    await prepararAutomacao(page, ligada);
    await page.goto("/automacao?aba=geral");

    const secao = card(page);
    await expect(secao).toBeVisible();
    await expect(secao.getByText(t.ajuda)).toBeVisible();
    const tempo = secao.getByLabel(t.tempo);
    if (ligada) await expect(tempo).toBeEnabled();
    else await expect(tempo).toBeDisabled();
    await expect(secao.getByLabel(`${t.quandoUsar} — Negociação`)).toHaveValue("Cliente pediu orçamento e está comparando preços.");
    await secao.scrollIntoViewIfNeeded();
    await secao.screenshot({ path: `${pasta}/classificacao-do-funil-${ligada ? "ligada" : "desligada"}.png`, animations: "disabled" });
  });
}

test("Descrição da etapa salva pelo PUT de etapa existente", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1400 });
  const { escritas } = await prepararAutomacao(page, true);
  await page.goto("/automacao?aba=geral");

  const campo = card(page).getByLabel(`${t.quandoUsar} — Novo contato`);
  await campo.fill("Primeira mensagem do cliente, ainda sem pedido.");
  await expect(card(page).getByText("47/1000")).toBeVisible();
  await card(page).getByRole("button", { name: textos.automacao.salvar }).nth(1).click();

  await expect.poll(() => escritas.length).toBe(1);
  expect(escritas[0].url).toContain("/api/v1/etapas/e1");
  expect(escritas[0].corpo).toEqual({ nome: "Novo contato", ordem: 1, corVisual: null, descricao: "Primeira mensagem do cliente, ainda sem pedido." });
});

test("Página inteira da aba Geral mostra onde o card ficou", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1400 });
  await prepararAutomacao(page, true);
  await page.goto("/automacao?aba=geral");
  await expect(card(page)).toBeVisible();
  await page.screenshot({ path: `${pasta}/aba-geral-com-classificacao.png`, fullPage: true, animations: "disabled" });
});
