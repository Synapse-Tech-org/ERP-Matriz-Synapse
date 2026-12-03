import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Catalogo, Nivel, Papel, Perfil } from "../src/lib/gestao/types";
import { dashboardFixture } from "./fixtures/dashboard-v2";
import { cartoesFixture, prepararFrontendV2 } from "./fixtures/frontend-v2";

const textos = JSON.parse(readFileSync(resolve("../backend/crm-app/src/main/resources/textos.json"), "utf8"));
const g = textos.telefonia.gestao;
const d = textos.telefonia.dashboard;
const j = textos.telefonia.janela;
const pasta = "../docs/telefonia/capturas";
const usuarioId = "a0000000-0000-4000-8000-000000000001";
const FLAGS = ["telefonia", "gestao_layout_v2", "atendimentos_layout_v2", "dashboard_layout_v2"];
const TAMANHOS = [[1440, 900], [390, 844]] as const;

const niveis = (nivel: Nivel) => Object.fromEntries(
  ["ATENDENTE", "OPERADOR", "SUBGESTOR", "GESTOR", "ADMINISTRADOR"].map((papel) => [papel, nivel]),
) as Record<Papel, Nivel>;
/** Sem o módulo Telefonia, como o backend publica hoje (Modulo.java). */
const catalogo: Catalogo = {
  modulos: ["atendimentos", "templates", "contatos", "resumo_ia", "tags"].map((id) => ({
    id, nivelMinimoPermitido: "SEM_ACESSO", flag: null, nivelMaximoPorPapel: niveis("GERENCIAR"), nivelPadraoPorPapel: niveis("EDITAR"),
  })),
  capacidades: [],
};
const perfis: Perfil[] = (["ATENDENTE", "GESTOR"] as const).map((papel) => ({
  papel, fixo: papel === "GESTOR", revisao: 1, usuarios: 3, permitidas: 0, total: 0, editavel: papel !== "GESTOR", capacidades: [],
  modulos: catalogo.modulos.map(({ id }) => ({ id, doPerfil: "EDITAR", excecao: null, efetivo: "EDITAR", minimo: "SEM_ACESSO", maximo: "GERENCIAR" })),
}));
const parametros = [
  ["atendimento.finalizar_fim_expediente.habilitado", "false"], ["atendimento.finalizar_inativos.habilitado", "false"],
  ["avaliacao_atendimento.habilitada", "false"],
].map(([chave, valor]) => ({ chave, valor, unidade: null, tipo: "BOOLEAN", valorMin: null, valorMax: null, descricao: null, atualizadoEm: "2026-11-18T00:00:00Z" }));

async function prepararGestao(page: Page, features: string[]) {
  const fixture = await prepararFrontendV2(page, { features, telefoneDoLead: "(61) 3033-400", dashboard: dashboardFixture });
  await page.route("**/api/auth/refresh", (rota) => rota.fulfill({
    json: {
      accessToken: ["fixture", Buffer.from(JSON.stringify({ sub: usuarioId, papel: "GESTOR" })).toString("base64url"), "unsigned"].join("."),
      expiraEmSegundos: 3600,
    },
  }));
  const capacidades = ["atendimentos.ver", "atendimentos.responder", "clientes.acessar", "contatos.ver", "dashboard.ver", "equipe.ver", "automacao.ver", "automacao.editar_parametros"];
  await page.route("**/api/v1/gestao/permissoes/minhas", (rota) => rota.fulfill({ json: {
    usuarioId, papel: "GESTOR", revisao: 1, acessaGestao: true, editaPerfis: true, editaExcecoes: true,
    capacidades: Object.fromEntries(capacidades.map((chave) => [chave, { permitido: true, motivo: "PERMITIDO", alcance: "TODOS" }])),
  } }));
  await page.route("**/api/v1/gestao/permissoes/catalogo", (rota) => rota.fulfill({ json: catalogo }));
  await page.route("**/api/v1/gestao/permissoes/perfis", (rota) => rota.fulfill({ json: perfis }));
  await page.route("**/api/v1/gestao/permissoes/usuarios", (rota) => rota.fulfill({ json: [] }));
  await page.route("**/api/v1/automacao/config", (rota) => rota.fulfill({ json: parametros }));
  return fixture;
}

async function noTema(page: Page, tema: "claro" | "escuro") {
  await page.addInitScript(([chave, valor]) => window.localStorage.setItem(chave, valor), [`synapse:aparencia:${usuarioId}:tema`, tema] as const);
}

/** Leva o elemento ao topo rolando só a área de conteúdo (scrollIntoView também empurra a moldura). */
const noTopo = (alvo: Locator) => alvo.evaluate((elemento) => {
  let area = elemento.parentElement;
  while (area && !(/auto|scroll/.test(getComputedStyle(area).overflowY) && area.scrollHeight > area.clientHeight)) area = area.parentElement;
  if (area) area.scrollTop += elemento.getBoundingClientRect().top - area.getBoundingClientRect().top - 12;
});

/** Sem animação: os switches saem na posição final. */
const fotografar = (page: Page, nome: string) => page.screenshot({ path: `${pasta}/${nome}.png`, animations: "disabled" });

/** Razão de contraste WCAG do texto sobre os fundos empilhados dos ancestrais. */
const contraste = (alvo: Locator) => alvo.evaluate((elemento) => {
  const ctx = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true })!;
  const pintar = (cor: string) => { ctx.fillStyle = cor; ctx.fillRect(0, 0, 1, 1); };
  const luminancia = () => {
    const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)).map((canal) => {
      const c = canal / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const fundos: string[] = [];
  for (let no: Element | null = elemento; no; no = no.parentElement) fundos.unshift(getComputedStyle(no).backgroundColor);
  pintar("#ffffff");
  fundos.forEach(pintar);
  const fundo = luminancia();
  pintar(getComputedStyle(elemento).color);
  const [escura, clara] = [fundo, luminancia()].sort((a, b) => a - b);
  return (clara + 0.05) / (escura + 0.05);
});
const CONTRASTE_MINIMO = 4.5;

const semRolagemHorizontal = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);

const secao = (page: Page) => page.locator('[data-slot="configuracoes-gerais-secao"]').filter({ has: page.locator('[data-slot="ligacoes-e-gravacao"]') });
const previa = (page: Page) => page.locator('[data-slot="previa-gravacao"]');
const alternar = (page: Page, nome: string) => page.getByRole("switch", { name: nome, exact: true }).click();

/** Passos a partir do padrão, na ordem em que a tela os oferece. */
const MODOS = [
  { modo: "livre", passo: null, botao: j.chamada.gravar, gravando: true },
  { modo: "obrigatoria", passo: g.podeDesligar, botao: j.chamada.gravarObrigatoria, gravando: true },
  { modo: "manual", passo: g.gravarPorPadrao, botao: j.chamada.gravar, gravando: false },
  { modo: "desligada", passo: g.podeGravar, botao: j.chamada.gravarDesligada, gravando: false },
] as const;

for (const tema of ["claro", "escuro"] as const) {
  for (const [largura, altura] of TAMANHOS) {
    test(`Ligações e gravação ${tema} em ${largura}px: 4 modos, itens em pausa e Abrir perfis`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      await noTema(page, tema);
      const fixture = await prepararGestao(page, FLAGS);
      const erros: string[] = [];
      page.on("pageerror", (erro) => erros.push(erro.message));
      await page.goto("/gestao?aba=geral");
      await expect(page.getByText(g.naoSalvo, { exact: true })).toBeVisible();
      await page.waitForLoadState("networkidle");

      for (const { modo, passo } of MODOS) {
        if (passo) await alternar(page, passo);
        await expect(previa(page)).toHaveAttribute("data-modo", modo);
        await expect(page.getByText(g.salvo, { exact: true })).toHaveCount(0);
        await noTopo(secao(page));
        await page.mouse.move(0, 0);
        await semRolagemHorizontal(page);
        await fotografar(page, `gravacao-${modo}-${tema}-${largura}`);
      }

      await alternar(page, g.gravarPorPadrao);
      const emPausa = page.locator('[data-slot="configuracao-em-pausa"]');
      await expect(emPausa).toHaveCount(3);
      await expect(page.getByRole("switch", { name: g.aviso })).toBeDisabled();
      const abrirPerfis = page.getByRole("button", { name: g.abrirPerfis });
      for (const texto of [page.getByRole("button", { name: g.canalFixo }), page.locator('[data-slot="gravacao-nao-salvo"]')]) {
        expect(await contraste(texto)).toBeGreaterThanOrEqual(CONTRASTE_MINIMO);
      }
      // Os prazos desabilitados não podem passar da borda do card no celular.
      const prazos = (await page.getByRole("group", { name: g.guarda }).boundingBox())!;
      const item = (await emPausa.nth(1).boundingBox())!;
      expect(prazos.x + prazos.width).toBeLessThanOrEqual(item.x + item.width + 1);
      await noTopo(emPausa.first());
      await expect(abrirPerfis).toBeInViewport();
      await fotografar(page, `gravacao-em-pausa-${tema}-${largura}`);

      await abrirPerfis.click();
      await expect(page).toHaveURL(/aba=permissoes&perfil=ATENDENTE&modulo=telefonia/);
      await expect(page.getByRole("region", { name: textos.gestao.modulos.tags.rotulo, exact: true })).toBeVisible();
      await semRolagemHorizontal(page);
      await fotografar(page, `perfis-${tema}-${largura}`);
      expect(fixture.desconhecidas).toEqual([]);
      expect(erros).toEqual([]);
    });

    test(`Dashboard ${tema} em ${largura}px com e sem os cards de ligações`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      await noTema(page, tema);
      const semFlag = FLAGS.filter((flag) => flag !== "telefonia");
      const fixture = await prepararGestao(page, semFlag);
      const tempoMedio = page.locator('[data-dashboard-kpi="tempoMedioSegundos"]');
      const cards = page.locator('[data-dashboard-kpi^="ligacoes"]');
      const capturar = async (nome: string) => {
        await page.waitForLoadState("networkidle");
        if (largura < 640) await noTopo(tempoMedio);
        await semRolagemHorizontal(page);
        await fotografar(page, `${nome}-${tema}-${largura}`);
      };
      await page.goto("/dashboard");
      await expect(tempoMedio).toBeVisible();
      await expect(cards).toHaveCount(0);
      await capturar("dashboard-sem-flag");

      await page.route("**/api/v1/config/features", (rota) => rota.fulfill({ json: FLAGS }));
      await page.reload();
      await expect(cards).toHaveCount(2);
      await expect(cards.locator('[data-slot="dashboard-selo-demonstracao"]', { hasText: d.demonstracao })).toHaveCount(2);
      await expect(page.getByTestId("kpi-ligacoesClientes")).toHaveText(/^\d/);
      await expect(page.getByTestId("kpi-ligacoesAtendidas")).toHaveText(/%$/);
      for (const selo of await cards.locator('[data-slot="dashboard-selo-demonstracao"]').all()) {
        expect(await contraste(selo)).toBeGreaterThanOrEqual(CONTRASTE_MINIMO);
      }
      await capturar("dashboard-com-flag");
      expect(fixture.desconhecidas).toEqual([]);
    });
  }
}

test("sem a flag, Configurações gerais não tem a seção de ligações", async ({ page }) => {
  await prepararGestao(page, FLAGS.filter((flag) => flag !== "telefonia"));
  await page.goto("/gestao?aba=geral");
  await expect(page.getByRole("switch").first()).toBeVisible();
  await expect(page.locator('[data-slot="ligacoes-e-gravacao"]')).toHaveCount(0);
});

test("a regra escolhida na Gestão muda o botão Gravar da janela de ligação", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await prepararGestao(page, FLAGS);
  const lead = cartoesFixture[0].leadNome;
  const janela = page.getByRole("dialog", { name: j.rotulo });
  // Navegação pelo menu: a regra da demonstração vive na memória da aba e não sobrevive a um reload.
  const irPara = (rota: string) => page.locator(`a[href="${rota}"]:visible`).first().click();
  await page.goto("/gestao?aba=geral");

  for (const { modo, passo, botao, gravando } of MODOS) {
    if (passo) await alternar(page, passo);
    await expect(previa(page)).toHaveAttribute("data-modo", modo);
    await irPara("/atendimentos");
    await page.getByRole("button", { name: j.entrada.novaLigacao }).click();
    await janela.getByRole("button", { name: new RegExp(`^${lead}`) }).first().click();
    await janela.getByRole("button", { name: j.ligarPara.replace("{alvo}", lead) }).click();
    const gravar = janela.getByRole("button", { name: botao, exact: true });
    await expect(gravar).toBeVisible();
    await expect(janela.getByText(j.chamada.chamando)).toHaveCount(0, { timeout: 10_000 });
    await expect(janela.getByText(j.chamada.gravando, { exact: true })).toHaveCount(gravando ? 1 : 0);
    await janela.getByRole("button", { name: j.chamada.desligar }).click();
    await expect(janela.getByText(j.fim.encerrada)).toBeVisible();
    await janela.getByRole("button", { name: j.fechar }).click();
    await irPara("/gestao");
    await page.getByRole("tab", { name: new RegExp(textos.gestao.abas.geral) }).click();
    await expect(previa(page)).toHaveAttribute("data-modo", modo);
  }
});
