import { expect, test, type Page } from "@playwright/test";

import { abrirConversa, prepararConversaLarga, type OpcoesDaConversaLarga } from "./fixtures/conversa-larga";

/** E256: a conversa ocupa a largura da coluna; cada bolha continua do tamanho do conteúdo, com teto. */
const TETO = 0.75;
const TETO_DA_MIDIA_PX = 532;
/** Folga da posição de leitura: arredondamento e quebra de linha. */
const TOLERANCIA_PX = 8;

const historico = (page: Page) => page.locator('[data-slot="historico-mensagens"]');

async function alternarSidebar(page: Page, fixada: boolean) {
  const slot = page.locator('[data-slot="sidebar-slot"]');
  const barra = page.locator('[data-slot="sidebar"]');
  const fixar = page.locator('[data-slot="sidebar-fixar"]');
  const prazo = { timeout: 2_000 };
  // O hover pode se perder no meio da animação da barra: a sequência inteira é repetida.
  await expect(async () => {
    await page.mouse.move(700, 300);
    if ((await slot.getAttribute("data-fixada")) !== String(fixada)) {
      // Recolhida, o botão não recebe clique: o ponteiro precisa expandir a barra antes.
      await barra.hover({ position: { x: 30, y: 300 }, ...prazo });
      await expect(barra).toHaveAttribute("data-state", "expanded", prazo);
      await fixar.click(prazo);
      await page.mouse.move(700, 300);
    }
    await fixar.blur(prazo);
    await expect(slot).toHaveAttribute("data-fixada", String(fixada), prazo);
    await expect(slot).toHaveAttribute("data-expandida", String(fixada), prazo);
  }).toPass({ timeout: 30_000 });
}

async function alternarPainel(page: Page, aberto: boolean) {
  const painel = page.locator('[data-slot="coluna-detalhes"]');
  if (((await painel.count()) > 0) !== aberto) {
    const nome = aberto ? "Reabrir detalhes do lead" : "Retrair detalhes do lead";
    await page.getByRole("button", { name: nome, exact: true }).click();
  }
  await expect(painel).toHaveCount(aberto ? 1 : 0);
}

/** Espera a largura parar de mudar (transição da sidebar) e a medição do virtualizador assentar. */
async function assentar(page: Page) {
  await historico(page).evaluate((el) => new Promise<void>((ok) => {
    let anterior = "";
    let iguais = 0;
    const olhar = () => {
      const atual = `${el.clientWidth}|${el.clientHeight}|${el.scrollHeight}|${el.scrollTop}`;
      iguais = atual === anterior ? iguais + 1 : 0;
      anterior = atual;
      if (iguais >= 20) ok();
      else requestAnimationFrame(olhar);
    };
    requestAnimationFrame(olhar);
  }));
}

/** A lista é virtualizada: sobe até a linha existir no DOM e a centraliza. */
async function mostrar(page: Page, id: string) {
  const linha = page.locator(`[data-mensagem-id="${id}"]`);
  if ((await linha.count()) === 0) await irAoFim(page);
  for (let passo = 0; passo < 80 && (await linha.count()) === 0; passo += 1) {
    await historico(page).evaluate((el) => { el.scrollTop -= el.clientHeight; });
    await assentar(page);
  }
  await linha.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await assentar(page);
  return linha;
}

async function irAoFim(page: Page) {
  for (let passo = 0; passo < 5; passo += 1) {
    await historico(page).evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await assentar(page);
  }
}

async function areaUtil(page: Page) {
  return historico(page).evaluate((el) => {
    const estilo = getComputedStyle(el);
    const caixa = el.getBoundingClientRect();
    const esquerda = caixa.left + parseFloat(estilo.paddingLeft);
    const direita = caixa.left + el.clientWidth - parseFloat(estilo.paddingRight);
    const lista = el.querySelector('[data-slot="mensagens-virtualizadas"]')!.getBoundingClientRect();
    return { esquerda, direita, largura: direita - esquerda, listaEsquerda: lista.left, listaDireita: lista.right };
  });
}

async function bolha(page: Page, id: string) {
  const linha = await mostrar(page, id);
  const caixa = await linha.locator('[data-slot="interacao-mensagem"], [data-slot="album-fotos"]').first().boundingBox();
  return { esquerda: caixa!.x, direita: caixa!.x + caixa!.width, largura: caixa!.width };
}

async function semEstouro(page: Page) {
  const excessos = await historico(page).evaluate((el) => {
    const limite = el.querySelector('[data-slot="mensagens-virtualizadas"]')!.getBoundingClientRect();
    const fora: string[] = [];
    el.querySelectorAll<HTMLElement>('[data-slot="interacao-mensagem"], [data-slot="interacao-mensagem"] *, [data-slot="album-fotos"], [data-slot="cartao-informacoes-chatbot"], [data-slot="linha-atendimento-recebido"]')
      .forEach((item) => {
        const caixa = item.getBoundingClientRect();
        if (caixa.width > 1 && (caixa.left < limite.left - 1 || caixa.right > limite.right + 1)) {
          fora.push(`${item.closest("[data-mensagem-id]")?.getAttribute("data-mensagem-id")}:${item.tagName}`);
        }
      });
    return { fora, rolagemDoHistorico: el.scrollWidth - el.clientWidth, rolagemDaPagina: document.documentElement.scrollWidth - innerWidth };
  });
  expect(excessos.fora).toEqual([]);
  expect(excessos.rolagemDoHistorico).toBeLessThanOrEqual(1);
  expect(excessos.rolagemDaPagina).toBeLessThanOrEqual(1);
}

async function verificarLargura(page: Page, telaEstreita = false) {
  const area = await areaUtil(page);
  // Sem coluna central: a lista vai de um respiro ao outro.
  expect(Math.abs(area.listaEsquerda - area.esquerda)).toBeLessThanOrEqual(1);
  expect(Math.abs(area.listaDireita - area.direita)).toBeLessThanOrEqual(1);

  const teto = telaEstreita ? area.largura - 44 : area.largura * TETO;
  for (const [id, lado] of [["longa-recebida", "esquerda"], ["longa-enviada", "direita"]] as const) {
    const medida = await bolha(page, id);
    expect(Math.abs(medida[lado] - area[lado])).toBeLessThanOrEqual(1);
    expect(medida.largura).toBeLessThanOrEqual(teto + 1);
    expect(medida.largura).toBeGreaterThanOrEqual(Math.min(teto, 700) - 2);
  }
  for (const [id, lado] of [["curta-recebida", "esquerda"], ["curta-enviada", "direita"]] as const) {
    const medida = await bolha(page, id);
    expect(Math.abs(medida[lado] - area[lado])).toBeLessThanOrEqual(1);
    expect(medida.largura).toBeLessThanOrEqual(220);
  }
  for (const id of ["imagem", "imagem-legenda", "video", "documento", "citacao"]) {
    const medida = await bolha(page, id);
    expect(medida.largura, id).toBeLessThanOrEqual(Math.min(teto, TETO_DA_MIDIA_PX) + 1);
  }
  await semEstouro(page);
  for (const id of ["audio", "localizacao", "contato", "botoes", "lista", "album-1"]) {
    expect((await bolha(page, id)).largura, id).toBeLessThanOrEqual(teto + 1);
    await semEstouro(page);
  }
}

async function larguraDoComposer(page: Page) {
  return page.locator('[data-slot="composer"]').evaluate((el) => {
    const estilo = getComputedStyle(el);
    const util = el.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
    return { util, caixa: el.firstElementChild!.getBoundingClientRect().width };
  });
}

async function preparar(page: Page, largura: number, altura: number, opcoes: OpcoesDaConversaLarga = {}) {
  await page.setViewportSize({ width: largura, height: altura });
  const fixture = await prepararConversaLarga(page, opcoes);
  await abrirConversa(page);
  await assentar(page);
  return fixture;
}

for (const { v2, largura, altura } of [
  { v2: true, largura: 1920, altura: 1080 },
  { v2: true, largura: 1440, altura: 900 },
  { v2: false, largura: 1920, altura: 1080 },
  { v2: false, largura: 1440, altura: 900 },
]) {
  test(`largura ${v2 ? "v2" : "legado"} ${largura}px: painel e sidebar abertos e fechados`, async ({ page }) => {
    test.setTimeout(180_000);
    const fixture = await preparar(page, largura, altura, { v2 });
    for (const painel of [true, false]) {
      await alternarPainel(page, painel);
      for (const fixada of [false, true]) {
        await alternarSidebar(page, fixada);
        await irAoFim(page);
        await verificarLargura(page);
        const composer = await larguraDoComposer(page);
        expect(Math.abs(composer.caixa - composer.util)).toBeLessThanOrEqual(1);
      }
    }
    expect(fixture.desconhecidas).toEqual([]);
  });
}

for (const v2 of [true, false]) {
  test(`largura ${v2 ? "v2" : "legado"} 390px: sem rolagem horizontal`, async ({ page }) => {
    test.setTimeout(120_000);
    await preparar(page, 390, 844, { v2 });
    await verificarLargura(page, true);
    const composer = await larguraDoComposer(page);
    expect(Math.abs(composer.caixa - composer.util)).toBeLessThanOrEqual(1);
  });

  test(`largura ${v2 ? "v2" : "legado"}: caixa de janela encerrada acompanha a coluna`, async ({ page }) => {
    await preparar(page, 1920, 1080, { v2, janelaFechada: true });
    const caixa = page.getByText("A janela de 24h encerrou").locator('xpath=ancestor::div[contains(@class,"rounded-xl")][1]');
    const medidas = await caixa.evaluate((el) => ({
      caixa: el.getBoundingClientRect().width,
      coluna: el.closest('[data-slot="coluna-conversa"]')!.clientWidth,
    }));
    expect(medidas.coluna - medidas.caixa).toBeLessThanOrEqual(34);
  });
}

/** Encostadas na borda, as bolhas continuam com menu alcançável e texto selecionável. */
for (const { largura, altura } of [{ largura: 1440, altura: 900 }, { largura: 390, altura: 844 }]) {
  test(`menus e seleção de texto nas duas bordas em ${largura}px`, async ({ page }) => {
    test.setTimeout(180_000);
    await preparar(page, largura, altura);
    await irAoFim(page);
    for (const id of ["curta-recebida", "curta-enviada", "longa-enviada"]) {
      const linha = await mostrar(page, id);
      await linha.locator('[data-slot="bolha-mensagem"]').hover();
      const acoes = linha.getByRole("button", { name: "Ações da mensagem" });
      const area = await areaUtil(page);
      const chevron = (await acoes.boundingBox())!;
      expect(chevron.x).toBeGreaterThanOrEqual(area.esquerda - 1);
      expect(chevron.x + chevron.width).toBeLessThanOrEqual(area.direita + 1);
      await acoes.click();
      const menu = page.locator('[data-slot="popover-content"]');
      await expect(menu.getByRole("button", { name: "Copiar" })).toBeVisible();
      await expect(menu).toBeInViewport({ ratio: 1 });
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
    }
    const texto = (await mostrar(page, "longa-enviada")).locator('[data-slot="bolha-mensagem"] p').last();
    await texto.click({ clickCount: 3 });
    expect(await page.evaluate(() => getSelection()!.toString())).toContain("Esta é uma frase sintética");
  });
}

/** Última linha inteira acima do composer e rolagem no fim. */
async function esperarFimVisivel(page: Page) {
  await assentar(page);
  const medida = await historico(page).evaluate((el) => {
    const ultima = el.querySelector('[data-mensagem-id="curta-enviada"]')?.getBoundingClientRect();
    const caixa = el.getBoundingClientRect();
    return {
      sobra: el.scrollHeight - el.clientHeight - el.scrollTop,
      folga: ultima ? caixa.bottom - parseFloat(getComputedStyle(el).paddingBottom) - ultima.bottom : null,
    };
  });
  expect(medida.folga).not.toBeNull();
  expect(medida.folga!).toBeGreaterThanOrEqual(-4);
  expect(medida.sobra).toBeLessThanOrEqual(4);
}

/** A linha que está sendo lida: a primeira cujo fundo passa do topo da área, mesmo cortada por ele. */
async function ancora(page: Page) {
  return historico(page).evaluate((el) => {
    const topo = el.getBoundingClientRect().top;
    const item = [...el.querySelectorAll<HTMLElement>("[data-mensagem-id]")]
      .find((linha) => linha.getBoundingClientRect().bottom > topo)!;
    const caixa = item.getBoundingClientRect();
    return { id: item.dataset.mensagemId!, distancia: caixa.top - topo, altura: caixa.height };
  });
}

type Ancora = Awaited<ReturnType<typeof ancora>>;

/** Quanto a linha saiu de onde deveria: cortada pelo topo, vale a fração que já tinha passado. */
async function deslocamento(page: Page, antes: Ancora) {
  const depois = await page.locator(`[data-mensagem-id="${antes.id}"]`).evaluate((item) => {
    const caixa = item.getBoundingClientRect();
    const area = item.closest('[data-slot="historico-mensagens"]')!.getBoundingClientRect();
    return { distancia: caixa.top - area.top, altura: caixa.height };
  });
  const esperada = antes.distancia < 0 ? (antes.distancia * depois.altura) / antes.altura : antes.distancia;
  return depois.distancia - esperada;
}

/** Posição da linha em cada quadro pintado enquanto a mudança acontece. */
async function quadrosPintados(page: Page, id: string, mudar: () => Promise<unknown>) {
  await page.locator(`[data-mensagem-id="${id}"]`).evaluate((item) => {
    const area = item.closest('[data-slot="historico-mensagens"]')!;
    const janela = window as unknown as { quadros: number[]; parar: boolean };
    janela.quadros = [];
    janela.parar = false;
    const canal = new MessageChannel();
    // A mensagem postada no rAF é atendida logo depois da pintura daquele quadro.
    canal.port1.onmessage = () => {
      janela.quadros.push(item.getBoundingClientRect().top - area.getBoundingClientRect().top);
      if (!janela.parar) requestAnimationFrame(() => canal.port2.postMessage(0));
    };
    requestAnimationFrame(() => canal.port2.postMessage(0));
  });
  await mudar();
  await assentar(page);
  return page.evaluate(() => {
    const janela = window as unknown as { quadros: number[]; parar: boolean };
    janela.parar = true;
    return janela.quadros;
  });
}

/** Põe o topo da linha `acima` pixels acima do topo da área. */
async function posicionar(page: Page, id: string, acima: number) {
  const linha = await mostrar(page, id);
  for (let passo = 0; passo < 3; passo += 1) {
    await linha.evaluate((item, px) => {
      const area = item.closest('[data-slot="historico-mensagens"]')!;
      area.scrollTop += item.getBoundingClientRect().top - area.getBoundingClientRect().top + px;
    }, acima);
    await assentar(page);
  }
}

const mudancas: Array<[string, (page: Page) => Promise<void>]> = [
  ["fixar a sidebar", (page) => alternarSidebar(page, true)],
  ["fechar o painel", (page) => alternarPainel(page, false)],
  ["estreitar a janela", (page) => page.setViewportSize({ width: 1180, height: 900 })],
  ["alargar a janela", (page) => page.setViewportSize({ width: 1920, height: 900 })],
  ["reabrir o painel", (page) => alternarPainel(page, true)],
  ["encurtar a janela", (page) => page.setViewportSize({ width: 1920, height: 640 })],
  ["devolver a altura", (page) => page.setViewportSize({ width: 1920, height: 900 })],
  ["soltar a sidebar", (page) => alternarSidebar(page, false)],
];

for (const v2 of [true, false]) {
  test(`rolagem ${v2 ? "v2" : "legado"}: quem está no fim continua vendo a última mensagem`, async ({ page }) => {
    test.setTimeout(120_000);
    await preparar(page, 1440, 900, { v2 });
    await irAoFim(page);
    await esperarFimVisivel(page);
    for (const [nome, mudar] of mudancas) {
      await test.step(nome, async () => {
        await mudar(page);
        await esperarFimVisivel(page);
      });
    }
  });

  test(`rolagem ${v2 ? "v2" : "legado"}: quem está no meio não perde o ponto de leitura`, async ({ page }, info) => {
    test.setTimeout(120_000);
    await preparar(page, 1440, 900, { v2 });
    await irAoFim(page);
    for (let passo = 0; passo < 3; passo += 1) {
      await historico(page).evaluate((el) => { el.scrollTop -= el.clientHeight; });
      await assentar(page);
    }
    for (const [nome, mudar] of mudancas) {
      await test.step(nome, async () => {
        const antes = await ancora(page);
        await mudar(page);
        await assentar(page);
        const desvio = Math.round(await deslocamento(page, antes));
        info.annotations.push({ type: "deslocamento", description: `${nome}: ${desvio}px` });
        console.log(`[${v2 ? "v2" : "legado"}] ${nome}: âncora ${antes.id} deslocou ${desvio}px`);
        expect.soft(Math.abs(desvio)).toBeLessThanOrEqual(TOLERANCIA_PX);
      });
    }
  });

  test(`rolagem ${v2 ? "v2" : "legado"}: carregar anteriores preserva a posição`, async ({ page }) => {
    test.setTimeout(120_000);
    const fixture = await preparar(page, 1440, 900, { v2, comAntigas: true });
    await alternarPainel(page, false);
    for (let passo = 0; passo < 60; passo += 1) {
      const noTopo = await historico(page).evaluate((el) => { el.scrollTop -= el.clientHeight; return el.scrollTop < 80; });
      await assentar(page);
      if (noTopo) break;
    }
    await expect(historico(page).getByRole("button", { name: /Carreg(ar|ando) mensagens/ })).toBeVisible();
    const antes = await ancora(page);
    const alturaAntes = await historico(page).evaluate((el) => el.scrollHeight);
    fixture.liberarAntigas();
    await expect.poll(() => historico(page).evaluate((el) => el.scrollHeight)).toBeGreaterThan(alturaAntes + 200);
    await assentar(page);
    const desvio = Math.round(await deslocamento(page, antes));
    console.log(`[${v2 ? "v2" : "legado"}] carregar anteriores: âncora ${antes.id} deslocou ${desvio}px`);
    expect(Math.abs(desvio)).toBeLessThanOrEqual(TOLERANCIA_PX);
  });

  test(`rolagem ${v2 ? "v2" : "legado"}: mensagem longa cortada pelo topo não salta, nem por um quadro`, async ({ page }) => {
    test.setTimeout(120_000);
    await preparar(page, 1440, 700, { v2 });
    await alternarPainel(page, false);
    await posicionar(page, "historico-20", 24);
    const trocas: Array<[string, () => Promise<unknown>]> = [
      ["abrir o painel", () => alternarPainel(page, true)],
      ["fechar o painel", () => alternarPainel(page, false)],
      ["alargar a janela", () => page.setViewportSize({ width: 1920, height: 700 })],
      ["estreitar a janela", () => page.setViewportSize({ width: 1180, height: 700 })],
    ];
    for (const [nome, mudar] of trocas) {
      await test.step(nome, async () => {
        const antes = await ancora(page);
        expect(antes.id).toBe("historico-20");
        expect(antes.distancia).toBeLessThan(0);
        const quadros = await quadrosPintados(page, antes.id, mudar);
        const desvio = await deslocamento(page, antes);
        const fim = quadros.at(-1)!;
        const depoisDaTroca = quadros.slice(quadros.findIndex((quadro) => quadro !== quadros[0]));
        const salto = Math.max(...depoisDaTroca.map((quadro) => Math.abs(quadro - fim)));
        console.log(`[${v2 ? "v2" : "legado"}] ${nome}: longa cortada desviou ${Math.round(desvio)}px, salto pintado ${Math.round(salto)}px`);
        expect.soft(Math.abs(desvio)).toBeLessThanOrEqual(TOLERANCIA_PX);
        expect.soft(salto).toBeLessThanOrEqual(TOLERANCIA_PX);
      });
    }
  });

  test(`rolagem ${v2 ? "v2" : "legado"}: PageUp logo depois de redimensionar não é desfeito`, async ({ page }) => {
    test.setTimeout(120_000);
    await preparar(page, 1440, 900, { v2 });
    /** Vai ao fim, estreita a janela e aperta PageUp depois de `esperaMs`; devolve quanto subiu. */
    const estreitarESubir = async (esperaMs: number) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await assentar(page);
      await irAoFim(page);
      // O clique no respiro lateral faz o teclado rolar a conversa, como para quem estava lendo.
      await historico(page).click({ position: { x: 4, y: 200 } });
      await page.setViewportSize({ width: 1180, height: 900 });
      await page.waitForTimeout(esperaMs);
      await page.keyboard.press("PageUp");
      await page.waitForTimeout(600);
      await assentar(page);
      return historico(page).evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
    };
    // Referência: a mesma sequência com a tecla apertada depois de a área já ter assentado.
    const depoisDeAssentar = await estreitarESubir(900);
    const durante = await estreitarESubir(40);
    console.log(`[${v2 ? "v2" : "legado"}] PageUp depois de assentar=${Math.round(depoisDeAssentar)} durante=${Math.round(durante)}`);
    expect(durante).toBeGreaterThanOrEqual(depoisDeAssentar - 40);
  });
}

/** Capturas para revisão: só rodam com E256_CAPTURAS=antes|depois, para não sobrescrever as versionadas. */
const prefixo = process.env.E256_CAPTURAS;

test("capturas da largura da conversa", async ({ page }) => {
  test.skip(!prefixo, "defina E256_CAPTURAS=antes|depois");
  test.setTimeout(180_000);
  const capturar = (nome: string) => page.screenshot({
    path: `../docs/e256/largura/${prefixo}-${nome}.png`,
    style: "nextjs-portal { display: none }",
  });
  const fim = async () => { await irAoFim(page); };

  await preparar(page, 1440, 900);
  for (const [painel, fixada] of [[true, false], [true, true], [false, true], [false, false]] as const) {
    await alternarPainel(page, painel);
    await alternarSidebar(page, fixada);
    await fim();
    await capturar(`1440-sidebar-${fixada ? "aberta" : "fechada"}-painel-${painel ? "aberto" : "fechado"}`);
  }
  await mostrar(page, "imagem");
  await capturar("1440-midia");
  await mostrar(page, "imagem-legenda");
  await capturar("1440-imagem-com-legenda");
  await mostrar(page, "documento");
  await capturar("1440-documento");

  await page.setViewportSize({ width: 1920, height: 1080 });
  await alternarPainel(page, true);
  await assentar(page);
  await fim();
  await capturar("1920-painel-aberto");
  await alternarPainel(page, false);
  await assentar(page);
  await fim();
  await capturar("1920-painel-fechado");
  await mostrar(page, "imagem-legenda");
  await capturar("1920-midia");

  await page.setViewportSize({ width: 390, height: 844 });
  await assentar(page);
  await fim();
  await capturar("390");
});

test("capturas do layout legado e da janela encerrada", async ({ browser }) => {
  test.skip(!prefixo, "defina E256_CAPTURAS=antes|depois");
  for (const [nome, opcoes] of [["legado-1920", { v2: false }], ["janela-encerrada-1920", { janelaFechada: true }]] as const) {
    const page = await browser.newPage();
    await preparar(page, 1920, 1080, opcoes);
    await alternarPainel(page, false);
    await irAoFim(page);
    await page.screenshot({ path: `../docs/e256/largura/${prefixo}-${nome}.png`, style: "nextjs-portal { display: none }" });
    await page.close();
  }
});
