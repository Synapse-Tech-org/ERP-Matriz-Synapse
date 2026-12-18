import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prepararFrontendV2, temaFixture } from "./fixtures/frontend-v2";

// E256: o tema da instância é o ponto de partida; a cor escolhida vale só para quem escolheu.
// Navegador real, dados sintéticos.
const textos = JSON.parse(readFileSync(resolve("../backend/crm-app/src/main/resources/textos.json"), "utf8"));
const temaDisbrel = JSON.parse(readFileSync(resolve("../docker/provisionamento/instancias/disbrel/tema-c-vermelho-8e0000.json"), "utf8"));
const pasta = "../docs/e256/tema";
const usuarioId = "a0000000-0000-4000-8000-000000000001";
const logoSintetica = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 44 44"><rect width="44" height="44" rx="12" fill="#ffffff"/></svg>';
const rotulos = textos.configuracoes.aparencia.cores;

type Modo = "claro" | "escuro";
type Escolha = "empresa" | "azul" | "verde" | "vermelho";

interface Cenario {
  tema: Record<string, unknown>;
  modo?: Modo;
  escolha?: Escolha;
  layoutV2?: boolean;
}

async function preparar(page: Page, { tema, modo = "claro", escolha = "empresa", layoutV2 = true }: Cenario) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepararFrontendV2(page, { features: layoutV2 ? ["atendimentos_layout_v2"] : [], tema });
  await page.route("**/api/v1/config/logo", (rota) => rota.fulfill({ contentType: "image/svg+xml", body: logoSintetica }));
  await page.route("**/api/v1/me", (rota) => rota.fulfill({ json: {
    id: usuarioId, nome: "Pessoa de teste", email: "pessoa@exemplo.test", telefone: null, cargo: null,
    fotoUrl: null, papel: "ATENDENTE", presenca: "ONLINE", usuarioTeste: false,
  } }));
  await page.addInitScript(([usuario, valorDoModo, valorDaEscolha]) => {
    const chave = (nome: string) => `synapse:aparencia:${usuario}:${nome}`;
    // Só na primeira carga da aba: o teste de troca ao vivo não pode ser desfeito pelo script.
    if (window.sessionStorage.getItem("preparado")) return;
    window.sessionStorage.setItem("preparado", "1");
    window.localStorage.setItem(chave("tema"), valorDoModo);
    // "Padrão da empresa" é o usuário que nunca escolheu: nada gravado.
    if (valorDaEscolha !== "empresa") window.localStorage.setItem(chave("destaque"), valorDaEscolha);
  }, [usuarioId, modo, escolha] as const);
  // Fotografa o <html> no instante em que o shell entra no DOM, antes de qualquer pintura dele.
  await page.addInitScript(() => {
    const registro: string[] = [];
    Object.assign(window, { paletasNaEntrada: registro });
    new MutationObserver((_mudancas, observador) => {
      if (!document.querySelector('[data-slot="page-canvas"]')) return;
      const dados = document.documentElement.dataset;
      registro.push(`${dados.paleta}/${dados.corDestaque}`);
      observador.disconnect();
    }).observe(document, { subtree: true, childList: true });
  });
}

const variavel = (page: Page, nome: string) =>
  page.evaluate((v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim().toLowerCase(), nome);
const naEntrada = (page: Page) =>
  page.evaluate(() => (window as unknown as { paletasNaEntrada: string[] }).paletasNaEntrada);

async function capturar(page: Page, nome: string) {
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.screenshot({ path: `${pasta}/${nome}-1440x900.png` });
}

async function abrirAtendimentos(page: Page) {
  await page.goto("/atendimentos");
  await page.getByText("Contato de verificação 1", { exact: true }).first().click();
  await expect(page.getByText("Mensagem sintética para verificar o histórico.").first()).toBeVisible();
}

async function abrirAparencia(page: Page) {
  await page.goto("/configuracoes");
  await page.getByRole("navigation", { name: textos.configuracoes.secoes })
    .getByRole("button", { name: textos.configuracoes.abaInterface }).click();
  await expect(page.getByRole("group", { name: textos.configuracoes.aparencia.cor })).toBeVisible();
}

async function expandirSidebar(page: Page) {
  await page.locator('[data-slot="sidebar"]').hover({ position: { x: 30, y: 420 } });
  await expect(page.locator('[data-slot="sidebar"]')).toHaveAttribute("data-state", "expanded");
  await page.waitForTimeout(400);
}

/** O que cada combinação precisa mostrar, lido do navegador. */
const ESPERADO = {
  disbrel: {
    empresa: { paleta: "empresa/vermelho", primaria: { claro: "#8e0000", escuro: "#d83535" }, sidebar: "#4a0000" },
    azul: { paleta: "synapse/azul", primaria: { claro: "#1f5fd6", escuro: "#3a70dd" }, sidebar: "#0c2a43" },
    verde: { paleta: "synapse/verde", primaria: { claro: "#0f7550", escuro: "#12855a" }, sidebar: "#062f20" },
  },
  "sem-tema": {
    empresa: { paleta: "empresa/azul", primaria: { claro: "#1f74e0", escuro: "#1f74e0" }, sidebar: "#0c2a43" },
    azul: { paleta: "synapse/azul", primaria: { claro: "#1f5fd6", escuro: "#3a70dd" }, sidebar: "#0c2a43" },
  },
} as const;

const INSTANCIAS = { disbrel: temaDisbrel, "sem-tema": temaFixture } as const;

test.beforeAll(() => { mkdirSync(resolve(pasta), { recursive: true }); });

for (const instancia of ["disbrel", "sem-tema"] as const) {
  for (const [escolha, esperado] of Object.entries(ESPERADO[instancia])) {
    for (const modo of ["claro", "escuro"] as const) {
      const prefixo = `${instancia}-${escolha === "empresa" ? "padrao-da-empresa" : escolha}`;

      test(`${prefixo} ${modo}: atendimentos e aparência`, async ({ page }) => {
        await preparar(page, { tema: INSTANCIAS[instancia], modo, escolha: escolha as Escolha });
        await abrirAtendimentos(page);

        expect(await naEntrada(page)).toEqual([esperado.paleta]);
        expect(await variavel(page, "--primary")).toBe(esperado.primaria[modo]);
        expect(await variavel(page, "--fundo-sidebar")).toBe(esperado.sidebar);
        await expandirSidebar(page);
        await capturar(page, `${prefixo}-atendimentos-${modo}`);

        await abrirAparencia(page);
        const nome = escolha === "empresa" ? rotulos.empresa : rotulos[escolha];
        await expect(page.getByRole("button", { name: nome, exact: true })).toHaveAttribute("aria-pressed", "true");
        await page.mouse.move(900, 450);
        await capturar(page, `${prefixo}-aparencia-${modo}`);
      });
    }
  }
}

// O caso que passou: tema vermelho sem corDestaquePadrao. As telas V2 caíam no azul fixo dos CSS modules.
test("padrão da empresa sem corDestaquePadrao: chaves e item ativo do menu ficam vermelhos", async ({ page }) => {
  await preparar(page, { tema: { ...temaDisbrel, corDestaquePadrao: undefined } });
  await abrirAparencia(page);
  const vermelho = "rgb(142, 0, 0)";

  await expect(page.getByRole("switch", { checked: true }).first()).toHaveCSS("background-color", vermelho);
  await expect(page.getByRole("navigation", { name: textos.configuracoes.secoes })
    .getByRole("button", { name: textos.configuracoes.abaInterface })).toHaveCSS("color", vermelho);
  await page.mouse.move(900, 450);
  await capturar(page, "disbrel-sem-destaque-padrao-da-empresa-aparencia-claro");
});

test("Vermelho numa instância sem tema: fundo, sidebar e botões ficam vermelhos", async ({ page }) => {
  await preparar(page, { tema: temaFixture, escolha: "vermelho" });
  await abrirAtendimentos(page);
  await expandirSidebar(page);

  expect(await variavel(page, "--primary")).toBe("#8e0000");
  await capturar(page, "sem-tema-vermelho-atendimentos-claro");
});

for (const [escolha, fundo] of [["empresa", "rgb(74, 0, 0)"], ["verde", "rgb(6, 47, 32)"], ["azul", "rgb(12, 42, 67)"]] as const) {
  test(`layout anterior (sidebar V1) acompanha a cor: ${escolha}`, async ({ page }) => {
    await preparar(page, { tema: temaDisbrel, escolha, layoutV2: false });
    await abrirAtendimentos(page);
    await expandirSidebar(page);

    await expect(page.locator('[data-slot="sidebar"]')).toHaveCSS("background-color", fundo);
    await capturar(page, `disbrel-${escolha === "empresa" ? "padrao-da-empresa" : escolha}-sidebar-v1-claro`);
  });
}

test("a troca vale na hora, sem recarregar, e chega à outra aba", async ({ page, context }) => {
  await preparar(page, { tema: temaDisbrel });
  await abrirAparencia(page);
  const outra = await context.newPage();
  await preparar(outra, { tema: temaDisbrel });
  await abrirAparencia(outra);
  await page.evaluate(() => Object.assign(window, { semRecarga: true }));

  await page.getByRole("button", { name: rotulos.verde, exact: true }).click();

  for (const aba of [page, outra]) {
    await expect(aba.locator("html")).toHaveAttribute("data-cor-destaque", "verde");
    await expect.poll(() => variavel(aba, "--primary")).toBe("#0f7550");
  }
  // A amostra da empresa continua com a cor da empresa.
  await expect(page.locator('[data-slot="aparencia-cor-empresa"] > span')).toHaveCSS("background-color", "rgb(142, 0, 0)");

  await outra.getByRole("button", { name: rotulos.empresa, exact: true }).click();
  await expect.poll(() => variavel(page, "--primary")).toBe("#8e0000");
  expect(await page.evaluate(() => (window as unknown as { semRecarga: boolean }).semRecarga)).toBe(true);
});

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;

/** A cor que um elemento pintado com a variável recebe na tela. */
const pintadoCom = (page: Page, nome: string) =>
  page.evaluate((v) => {
    const prova = document.createElement("span");
    prova.style.backgroundColor = `var(${v})`;
    document.body.append(prova);
    const resultado = getComputedStyle(prova).backgroundColor;
    prova.remove();
    return resultado;
  }, nome);

test("no escuro cada amostra mostra o tom que a cor aplica", async ({ page }) => {
  await preparar(page, { tema: temaDisbrel, modo: "escuro" });
  await abrirAparencia(page);

  // TONS.escuro de paleta-synapse.ts; o teste unitário confere o contraste de cada um.
  const tons = { azul: "#3a70dd", indigo: "#6a62ec", petroleo: "#118279", verde: "#12855a", ambar: "#ab630e", vermelho: "#d83535" } as const;
  for (const [nome, tom] of Object.entries(tons)) {
    await expect.soft(page.getByRole("button", { name: rotulos[nome], exact: true }), nome)
      .toHaveCSS("background-color", rgb(tom));
  }
});

for (const destaque of ["indigo", "verde", "ambar"]) {
  for (const modo of ["claro", "escuro"] as const) {
    test(`amostra da empresa é a cor da tela: corDestaquePadrao ${destaque}, ${modo}`, async ({ page }) => {
      await preparar(page, { tema: { ...temaFixture, corDestaquePadrao: destaque }, modo });
      await abrirAparencia(page);
      await expect(page.locator("html")).toHaveAttribute("data-cor-destaque", destaque);
      const amostra = page.locator('[data-slot="aparencia-cor-empresa"] > span');
      const daTela = await pintadoCom(page, "--primary");

      await expect(amostra).toHaveCSS("background-color", daTela);
      await page.getByRole("button", { name: rotulos.azul, exact: true }).click();
      await expect(amostra).toHaveCSS("background-color", daTela);
    });
  }
}

test("texto de erro no escuro: tom claro com cor escolhida, sem mudar o padrão da empresa", async ({ page }) => {
  await preparar(page, { tema: temaDisbrel, modo: "escuro", escolha: "azul" });
  await abrirAparencia(page);
  await expect.poll(() => pintadoCom(page, "--destructive")).toBe(rgb("#ffb4ab"));
  expect(await pintadoCom(page, "--cor-perigo-fundo")).toBe(rgb("#c0392b"));

  await page.getByRole("button", { name: rotulos.empresa, exact: true }).click();
  // No padrão da empresa continua o erro da instância (o do Disbrel é diferente do tema base).
  await expect.poll(() => pintadoCom(page, "--destructive")).toBe(rgb(temaDisbrel.corErro));
});
