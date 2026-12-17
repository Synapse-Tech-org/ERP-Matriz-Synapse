import { expect, test } from "@playwright/test";

import { prepararFrontendV2 } from "./fixtures/frontend-v2";
import { abrirFicha, camposDaFicha, prepararFicha, temaEscuro } from "./fixtures/ficha-dados";

const PASTA = "../docs/evidencias/e253-ficha-dados";
const semSelo = "nextjs-portal { display: none }";

test.use({ viewport: { width: 1440, height: 1700 } });

test("ficha com dados editáveis e campos da instância", async ({ page }) => {
  await prepararFicha(page);
  const coluna = await abrirFicha(page);
  await expect(coluna.getByText("529.982.247-25")).toBeVisible();
  await expect(coluna.getByText("Convênio")).toBeVisible();
  await coluna.screenshot({ path: `${PASTA}/ficha-depois.png`, style: semSelo });

  await coluna.getByRole("button", { name: "Editar CPF" }).click();
  const editor = page.getByRole("dialog");
  await expect(editor.getByRole("textbox", { name: "CPF" })).toHaveValue("529.982.247-25");
  await editor.screenshot({ path: `${PASTA}/editor-de-campo.png`, style: semSelo });
});

test("ficha no tema escuro da instância", async ({ page }) => {
  await prepararFicha(page, temaEscuro, false);
  const coluna = await abrirFicha(page);
  await expect(coluna.getByText("529.982.247-25")).toBeVisible();
  // Fundo do app no tema da fixture: prova que a captura saiu escura de verdade.
  await expect(page.locator('[data-slot="painel-detalhes-lead"]')).toHaveCSS("background-color", "rgb(18, 18, 18)");
  await coluna.screenshot({ path: `${PASTA}/ficha-depois-escuro.png`, style: semSelo });
});

test("Gestão lista os campos da ficha", async ({ page }) => {
  await prepararFrontendV2(page, { acessaGestao: true, capacidadesExtras: ["automacao.ver", "automacao.editar_parametros"] });
  await page.route("**/api/v1/automacao/config", (rota) => rota.fulfill({ json: [] }));
  await page.route("**/api/v1/campos-customizados/gestao", (rota) => rota.fulfill({
    json: camposDaFicha.map((campo, ordem) => ({
      ...campo, ordem, ativo: true, desativacaoBloqueada: campo.chave === "data_nascimento",
    })),
  }));
  await page.goto("/gestao?aba=geral");
  const secao = page.locator('[data-slot="configuracoes-gerais-secao"]').filter({ hasText: "Campos da ficha" });
  await expect(secao.getByText("Convênio")).toBeVisible();
  await secao.screenshot({ path: `${PASTA}/gestao-campos-da-ficha.png`, style: semSelo });

  await secao.getByRole("button", { name: "Editar Plano" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("dialog").screenshot({ path: `${PASTA}/gestao-editar-campo.png`, style: semSelo });
});
