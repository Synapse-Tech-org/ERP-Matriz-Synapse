import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { prepararFrontendV2 } from "./fixtures/frontend-v2";

// E257: vídeo de tutorial no primeiro acesso e na Ajuda, em navegador real. Dados sintéticos.
// Precisa de um navegador com H.264 (PLAYWRIGHT_CHROMIUM_EXECUTABLE apontando para o Chrome).
const textos = JSON.parse(readFileSync(resolve("../backend/crm-app/src/main/resources/textos.json"), "utf8"));
const passo = textos.trocarSenha.primeiroAcesso;
const video = passo.video;
const pasta = "../docs/evidencias/e257-video-tutorial";
const usuarioId = "a0000000-0000-4000-8000-000000000001";

const token = (senhaProvisoria: boolean) => ["fixture", Buffer.from(JSON.stringify({
  sub: usuarioId, papel: "ATENDENTE", senha_provisoria: senhaProvisoria,
})).toString("base64url"), "unsigned"].join(".");

async function preparar(page: Page, { largura = 1440, altura = 900, modo = "claro", senhaProvisoria = false } = {}) {
  mkdirSync(resolve(pasta), { recursive: true });
  await page.setViewportSize({ width: largura, height: altura });
  await prepararFrontendV2(page, { features: ["atendimentos_layout_v2"] });
  await page.route("**/api/auth/refresh", (rota) => rota.fulfill({ json: { accessToken: token(senhaProvisoria), expiraEmSegundos: 900 } }));
  await page.route("**/api/auth/trocar-senha", (rota) => rota.fulfill({ json: { accessToken: token(false), expiraEmSegundos: 900 } }));
  await page.route("**/api/v1/me", (rota) => rota.fulfill({ json: {
    id: usuarioId, nome: "Pessoa de teste", email: "pessoa@exemplo.test", telefone: null, cargo: null,
    fotoUrl: null, papel: "ATENDENTE", presenca: "ONLINE", usuarioTeste: false,
  } }));
  await page.addInitScript(([chave, valor]) => window.localStorage.setItem(chave, valor),
    [`synapse:aparencia:${usuarioId}:tema`, modo] as const);
}

// O selo de desenvolvimento do Next não faz parte do produto: fica fora das capturas.
async function capturar(page: Page, nome: string) {
  await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
  await page.screenshot({ path: `${pasta}/${nome}.png` });
}

const estado = (page: Page) => page.getByLabel(video.rotulo).evaluate((elemento) => {
  const player = elemento as HTMLVideoElement;
  return { pausado: player.paused, segundos: Math.round(player.duration), largura: player.videoWidth };
});

async function chegarNaEtapaDoVideo(page: Page) {
  await page.goto("/trocar-senha");
  await page.locator("#senha-atual").fill("provisoria-local");
  await page.locator("#nova-senha").fill("nova-senha-local");
  await page.locator("#confirmar-senha").fill("nova-senha-local");
  await page.getByRole("button", { name: textos.trocarSenha.botaoSalvar }).click();
  await page.getByRole("button", { name: passo.pular }).click();
  // Metadados carregados de verdade: o arquivo é servido e o navegador sabe tocá-lo.
  await expect.poll(async () => (await estado(page)).largura).toBe(1920);
  expect(await estado(page)).toEqual({ pausado: true, segundos: 217, largura: 1920 });
}

for (const [nome, largura, altura] of [["desktop-1440x900", 1440, 900], ["celular-390x844", 390, 844]] as const) {
  test(`etapa 3 do primeiro acesso (${nome})`, async ({ page }) => {
    await preparar(page, { largura, altura, senhaProvisoria: true });
    await chegarNaEtapaDoVideo(page);

    const caixa = (await page.getByLabel(video.rotulo).boundingBox())!;
    expect(caixa.x).toBeGreaterThanOrEqual(0);
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(largura);
    expect(caixa.width / caixa.height).toBeCloseTo(16 / 9, 1);
    await capturar(page, `primeiro-acesso-${nome}`);

    const concluir = page.getByRole("button", { name: passo.concluir });
    await concluir.scrollIntoViewIfNeeded();
    await expect(concluir).toBeInViewport();
    if (largura < 500) await capturar(page, `primeiro-acesso-${nome}-rolado`);
  });
}

for (const modo of ["claro", "escuro"] as const) {
  test(`tutorial na Ajuda (${modo})`, async ({ page }) => {
    await preparar(page, { modo });
    await page.goto("/configuracoes");
    await page.getByRole("navigation", { name: textos.configuracoes.secoes })
      .getByRole("button", { name: textos.configuracoes.abaAjuda }).click();
    await capturar(page, `ajuda-cartao-${modo}`);
    await page.getByRole("button", { name: video.cartaoAcao }).click();
    const dialogo = page.getByRole("dialog", { name: video.cartaoTitulo });
    await expect.poll(async () => (await estado(page)).largura).toBe(1920);
    expect((await estado(page)).pausado).toBe(true);
    await capturar(page, `ajuda-dialogo-${modo}`);

    // Toca (sem som, para a política de autoplay não interferir) e confere que fechar pausa.
    const player = (await page.getByLabel(video.rotulo).elementHandle())!;
    await player.evaluate(async (elemento) => {
      (elemento as HTMLVideoElement).muted = true;
      await (elemento as HTMLVideoElement).play();
    });
    await page.keyboard.press("Escape");
    await expect(dialogo).toBeHidden();
    expect(await player.evaluate((elemento) => (elemento as HTMLVideoElement).paused)).toBe(true);
  });
}
