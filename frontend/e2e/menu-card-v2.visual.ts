import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { cartoesFixture, prepararFrontendV2 } from "./fixtures/frontend-v2";

// E244: menu "⋮" do card e os três indicadores pessoais, em navegador real, 1440×900 e 390×844, claro e escuro.
// Dados sintéticos. O "lado a lado" usa o trecho do mockup reconstruído com os estilos do próprio AtendimentosV2.dc.html
// (o arquivo depende de um runtime que não está no repositório).
const pasta = "../docs/refatoracao-frontend/implementacao";
const usuarioId = "a0000000-0000-4000-8000-000000000001";
const textos = JSON.parse(readFileSync(resolve("../backend/crm-app/src/main/resources/textos.json"), "utf8"));
const m = textos.atendimentos.cartao.menu;

const agora = new Date().toISOString();
const cartoes = cartoesFixture.map((cartao, indice) => ({
  ...cartao,
  atendimentoAtivoId: cartao.atendimentoId,
  ...(indice === 0 ? { fixado: true, fixadoEm: agora, silenciado: true, naoLidas: 0 } : {}),
  ...(indice === 1 ? { marcadaNaoLida: true, naoLidas: 0 } : {}),
  ...(indice === 2 ? { naoLidas: 2 } : {}),
}));

async function preparar(page: Page, tema: "claro" | "escuro") {
  await page.addInitScript(([chave, valor]) => window.localStorage.setItem(chave, valor), [`synapse:aparencia:${usuarioId}:tema`, tema] as const);
  const fixture = await prepararFrontendV2(page, { features: ["atendimentos_layout_v2"] });
  // Registrada depois, esta rota tem precedência: os cards trazem as marcas pessoais.
  await page.route("**/api/v1/atendimentos/inbox**", (rota) => rota.fulfill({ json: { itens: cartoes, proximoCursor: null } }));
  // A fixture comum não concede transferir/finalizar; aqui o menu aparece completo, como para quem pode.
  const capacidades = ["atendimentos.ver", "atendimentos.responder", "atendimentos.transferir", "atendimentos.finalizar",
    "contatos.ver", "contatos.editar", "clientes.acessar"];
  await page.route("**/api/v1/gestao/permissoes/minhas", (rota) => rota.fulfill({ json: {
    usuarioId, papel: "ATENDENTE", revisao: "fixture", acessaGestao: false,
    capacidades: Object.fromEntries(capacidades.map((chave) => [chave, { permitido: true, alcance: "MEUS" }])),
  } }));
  return fixture;
}

const menuDoPrimeiro = (page: Page) => page.locator('[data-slot="cartao-menu"]').first();

for (const [largura, altura] of [[1440, 900], [390, 844]] as const) {
  for (const tema of ["claro", "escuro"] as const) {
    test(`E244: menu ⋮ e indicadores em ${largura}px, tema ${tema}`, async ({ page }) => {
      await page.setViewportSize({ width: largura, height: altura });
      const fixture = await preparar(page, tema);
      const erros: string[] = [];
      page.on("pageerror", (erro) => erros.push(erro.message));
      await page.goto("/atendimentos");
      await expect(page.locator('[data-slot="pagina-atendimentos"]')).toHaveAttribute("data-layout", "v2");
      await expect(page.getByRole("img", { name: m.indicadorFixado }).first()).toBeVisible();
      await page.waitForLoadState("networkidle");

      // Indicadores: alfinete e sino cortado no fixado (primeiro), ponto sem número no marcado como não lido.
      await expect(page.getByRole("img", { name: m.indicadorSilenciado }).first()).toBeVisible();
      await expect(page.getByRole("img", { name: m.indicadorNaoLida }).first()).toBeVisible();
      // No toque não há hover: o ⋮ fica sempre visível.
      await expect(menuDoPrimeiro(page)).toBeVisible();
      expect(await menuDoPrimeiro(page).evaluate((no) => getComputedStyle(no).opacity)).toBe("1");
      const lista = page.locator('[data-slot="lista-conversas"]');
      await lista.screenshot({ path: `${pasta}/e244-indicadores-${largura}-${tema}.png` });

      // Teclado: Tab sai do card para o ⋮, Enter abre, seta percorre, Esc fecha — sem abrir a conversa.
      await page.locator('[data-slot="cartao-conversa"]').first().focus();
      await page.keyboard.press("Tab");
      await expect(menuDoPrimeiro(page)).toBeFocused();
      await page.keyboard.press("Enter");
      const menu = page.getByRole("menu");
      await expect(menu).toBeVisible();
      await expect(menu.getByRole("menuitem")).toHaveText([m.marcarNaoLida, m.desafixar, m.reativar, m.transferir, m.finalizar].map((texto) => new RegExp(texto)));
      // "Finalizar atendimento" legível: contraste ≥ 4,5:1 sobre o fundo do menu, nos dois temas.
      const contraste = await menu.evaluate((popup) => {
        const item = Array.from(popup.querySelectorAll('[data-variant="destructive"]'))[0] as HTMLElement;
        const rgb = (cor: string) => (cor.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
        const lum = (cor: string) => {
          const [r, g, b] = rgb(cor).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const [a, b] = [lum(getComputedStyle(item).color), lum(getComputedStyle(popup).backgroundColor)].sort((x, y) => y - x);
        return (a + 0.05) / (b + 0.05);
      });
      console.log(`E244_CONTRASTE_FINALIZAR ${largura} ${tema} ${contraste.toFixed(2)}`);
      expect(contraste).toBeGreaterThanOrEqual(4.5);
      // Aberto pelo teclado, o primeiro item já recebe o foco; a seta desce para o seguinte.
      await expect(menu.getByRole("menuitem").first()).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(menu.getByRole("menuitem").nth(1)).toBeFocused();
      await page.screenshot({ path: `${pasta}/e244-menu-${largura}-${tema}.png`, style: "nextjs-portal { display: none }" });
      const recorteDoMenu = await menu.boundingBox();
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden();
      await expect(page.locator('[data-slot="cabecalho-conversa"]')).toHaveCount(0);
      expect(fixture.requisicoes.some((caminho) => caminho.includes("/leitura"))).toBe(false);

      // Sem rolagem horizontal da página, inclusive com o menu aberto em 390 px.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
      expect(recorteDoMenu!.x).toBeGreaterThanOrEqual(0);
      expect(recorteDoMenu!.x + recorteDoMenu!.width).toBeLessThanOrEqual(largura);

      await ladoALado(page, largura, tema);
      expect(fixture.desconhecidas).toEqual([]);
      expect(erros).toEqual([]);
    });
  }
}

// E261: com painel operacional a abertura é assíncrona e apagava o pedido de transferência feito pelo menu.
for (const jaAberta of [false, true]) {
  test(`E261: Transferir pelo ⋮ mantém a janela com painel operacional, conversa ${jaAberta ? "já aberta" : "fechada"}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const instante = new Date();
    const amanha = new Date(instante.getTime() + 86_400_000).toISOString();
    const fixture = await prepararFrontendV2(page, {
      features: ["atendimentos_layout_v2"],
      capacidadesExtras: ["atendimentos.transferir"],
      painelOperacional: {
        atualizadoEm: instante.toISOString(), finalizadosInicio: instante.toISOString(), finalizadosFim: amanha,
        proximaTransicaoEm: amanha, fuso: "America/Sao_Paulo", limiteMinutos: 20,
        equipe: [{
          atendenteId: usuarioId, nome: "Pessoa de teste", fotoUrl: null, papel: "ATENDENTE", presenca: "ONLINE",
          entrada: false, elegivel: true,
          contagens: { novasMensagens: 0, novasConversas: 0, ativos: 4, pendentes: 0, semResposta: 0, finalizados: 0,
            emAberto: 4, potenciais: 0, esperaDesde: null },
        }],
      },
    });
    await page.goto("/atendimentos");
    const primeiroCartao = page.locator('[data-slot="cartao-fila-operacional"]').first();
    await expect(primeiroCartao).toBeVisible();
    const cabecalho = page.locator('[data-slot="cabecalho-conversa"]');
    await expect(cabecalho).toHaveCount(0);
    if (jaAberta) {
      await primeiroCartao.click();
      await expect(cabecalho).toBeVisible();
      await page.waitForLoadState("networkidle");
    }

    await menuDoPrimeiro(page).click();
    await page.getByRole("menuitem", { name: m.transferir }).click();
    // Aqui a espera é a própria verificação: o defeito era a janela sumir logo depois de aparecer.
    await page.waitForTimeout(1_000);
    const dialogo = page.getByRole("dialog", { name: textos.atendimentos.transferir.titulo });
    await expect(dialogo).toBeVisible();
    await expect(dialogo.getByText("Colega de verificação")).toBeVisible();
    expect(fixture.desconhecidas).toEqual([]);
  });
}

/** Trecho do mockup (card + menu aberto) com os estilos inline de AtendimentosV2.dc.html, ao lado da captura real. */
async function ladoALado(page: Page, largura: number, tema: string) {
  const real = readFileSync(`${pasta}/e244-menu-${largura}-${tema}.png`).toString("base64");
  const glifo = (codigo: string) => `<i style="font-family:ri;font-style:normal;font-size:16px;color:#6B7385;flex:none">&#x${codigo};</i>`;
  const item = "display:flex;align-items:center;gap:10px;width:100%;height:36px;padding:0 10px;border:0;border-radius:10px;background:transparent;color:#1A2233;font-family:inherit;font-size:12.5px;font-weight:500;text-align:left;cursor:pointer";
  const mockup = `
    <div style="position:relative;width:340px;padding:10px;background:#fff;border-radius:18px;font-family:Geist,system-ui,sans-serif;font-size:14px;color:#0E1220">
      <div style="position:relative;display:flex;gap:12px;padding:12px;border-radius:14px;border:1px solid transparent">
        <div style="width:42px;height:42px;border-radius:50%;background:#5B7BD5;color:#fff;font-weight:600;font-size:14px;display:flex;align-items:center;justify-content:center;flex:none">CV</div>
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:6px"><span style="font-size:13.5px;font-weight:600;color:#1A2233">Contato de verificação 1</span><span style="margin-left:auto;font-size:12px;color:#9CA3B0">12:00</span></div>
          <div style="font-size:13px;color:#5B6274;margin-top:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Mensagem sintética para validar a apresentação.</div>
          <div style="display:flex;align-items:center;gap:6px;margin-top:9px"><span style="margin-left:auto;display:flex;align-items:center;gap:6px">
            <span style="width:22px;height:22px;border-radius:50%;background:#F1F2F4;color:#3A4354;border:1px solid #E6E7EB;font-size:9.5px;font-weight:600;display:flex;align-items:center;justify-content:center">PT</span>
            <button style="width:24px;height:24px;border-radius:7px;border:0;background:#E7EAEF;color:#8B91A0;font-size:15px;display:flex;align-items:center;justify-content:center;padding:0"><i style="font-family:ri;font-style:normal">&#xef76;</i></button>
          </span></div>
        </div>
        <div style="position:absolute;right:10px;top:calc(100% - 14px);width:232px;background:#fff;border:1px solid #E6E7EB;border-radius:14px;box-shadow:0 1px 2px rgba(16,24,40,.05),0 20px 44px -18px rgba(16,24,40,.42);padding:6px;z-index:95;text-align:left">
          <button style="${item}">${glifo("ef02")}Marcar como não lida</button>
          <button style="${item}">${glifo("f039")}Fixar no topo</button>
          <button style="${item}">${glifo("ef9c")}Silenciar</button>
          <button style="${item}">${glifo("ea62")}Transferir</button>
          <div style="height:1px;background:#F1F2F4;margin:5px 8px"></div>
          <button style="${item.replace("color:#1A2233", "color:#C8352A")}"><i style="font-family:ri;font-style:normal;font-size:16px;color:#C8352A;flex:none">&#xeb79;</i>Finalizar atendimento</button>
        </div>
      </div>
      <div style="height:250px"></div>
    </div>`;
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      @font-face{font-family:ri;src:url("/fonts/remixicon-4.5.0.woff2") format("woff2")}
      body{margin:0;padding:24px;background:#E9EBEF;font-family:system-ui,sans-serif;display:flex;gap:24px;align-items:flex-start}
      figure{margin:0;display:flex;flex-direction:column;gap:8px} figcaption{font-size:14px;color:#333}
      img{max-width:1100px;max-height:900px;border:1px solid #ccc}
    </style></head><body>
      <figure><figcaption>Mockup (AtendimentosV2.dc.html, linhas 63–93 e 1159–1167)</figcaption>${mockup}</figure>
      <figure><figcaption>Entregue — ${largura}px, tema ${tema}</figcaption><img src="data:image/png;base64,${real}"></figure>
    </body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${pasta}/e244-lado-a-lado-${largura}-${tema}.png`, fullPage: true });
}
