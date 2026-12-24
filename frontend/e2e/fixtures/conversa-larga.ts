import type { Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { MensagemResposta } from "../../src/lib/atendimento/types";
import { cartoesFixture, prepararFrontendV2 } from "./frontend-v2";

/** Conversa sintética com todos os formatos de bolha, para medir a largura da área de mensagens. */
const atendimentoAtual = cartoesFixture[0].atendimentoId;
const atendimentoAnterior = cartoesFixture[14].atendimentoId;
const MINUTO = 60_000;
const MIDIA = "http://midia.fixture.test";

const FRASE = "Esta é uma frase sintética bem comprida para verificar como o texto quebra quando a área da conversa muda de largura. ";

type Parcial = Partial<MensagemResposta> & { id: string };

function mensagem(parcial: Parcial, minutosAtras: number): MensagemResposta {
  const remetenteTipo = parcial.remetenteTipo ?? "LEAD";
  return {
    atendimentoId: atendimentoAtual,
    remetenteTipo,
    remetenteId: remetenteTipo === "ATENDENTE" ? cartoesFixture[0].atendenteId : null,
    remetenteNome: remetenteTipo === "ATENDENTE" ? "Pessoa de teste" : null,
    tipo: "TEXTO",
    conteudo: null,
    midiaUrl: null,
    midiaMetadados: null,
    opcoes: null,
    statusEntrega: "ENTREGUE",
    erroEntrega: null,
    enviadoEm: new Date(Date.now() - minutosAtras * MINUTO).toISOString(),
    ...parcial,
  };
}

const enviada = "ATENDENTE" as const;
const meta = (valor: unknown) => JSON.stringify(valor);

/** As 40 primeiras são histórico de enchimento; as demais, o mostruário perto do fim. */
function paginaRecente(): MensagemResposta[] {
  const enchimento = Array.from({ length: 40 }, (_, i) => mensagem({
    id: `historico-${i}`,
    remetenteTipo: i % 2 ? enviada : "LEAD",
    // A 21ª é alta o bastante para ficar cortada pelo topo da área.
    conteudo: `Histórico ${i + 1}. ${FRASE.repeat(i === 20 ? 14 : 1 + (i % 3))}`,
    ...(i < 6 ? { atendimentoId: atendimentoAnterior } : {}),
  }, 3000 - i));

  const mostruario: Parcial[] = [
    { id: "imagem", tipo: "IMAGEM", midiaUrl: `${MIDIA}/foto.svg`, midiaMetadados: meta({ nome: "foto.svg", legenda: "Imagem recebida" }) },
    { id: "imagem-legenda", tipo: "IMAGEM", midiaUrl: `${MIDIA}/foto.svg?legenda`, midiaMetadados: meta({ nome: "foto.svg", legenda: FRASE.repeat(3) }) },
    ...[1, 2, 3].map((n): Parcial => ({ id: `album-${n}`, remetenteTipo: enviada, tipo: "IMAGEM", midiaUrl: `${MIDIA}/foto.svg?${n}` })),
    { id: "video", remetenteTipo: enviada, tipo: "VIDEO", midiaUrl: `${MIDIA}/video.webm`, midiaMetadados: meta({ nome: "video.webm" }) },
    { id: "audio", tipo: "AUDIO", midiaUrl: `${MIDIA}/audio.ogg` },
    { id: "documento", tipo: "DOCUMENTO", midiaUrl: `${MIDIA}/doc.pdf`, midiaMetadados: meta({ nome: `relatorio-${"muito-comprido-".repeat(12)}final.pdf`, tamanho: 245_760 }) },
    { id: "localizacao", remetenteTipo: enviada, tipo: "LOCALIZACAO", midiaMetadados: meta({ nome: "Local sintético", endereco: "Quadra de verificação 10, conjunto B, lote 3", latitude: -15.79, longitude: -47.88 }) },
    { id: "contato", tipo: "CONTATO", midiaMetadados: meta({ contatos: [{ nome: "Pessoa Compartilhada", telefones: [{ numero: "+55 61 90000-0000" }] }] }) },
    { id: "botoes", remetenteTipo: "IA", tipo: "BOTOES", conteudo: "Escolha uma opção para continuar.", opcoes: meta([{ id: "1", titulo: "Primeira opção" }, { id: "2", titulo: "Segunda opção" }]) },
    { id: "lista", remetenteTipo: "IA", tipo: "LISTA", conteudo: FRASE.repeat(2), opcoes: meta([{ id: "1", titulo: "Item um", descricao: "Descrição do item" }]) },
    { id: "longa-recebida", conteudo: FRASE.repeat(5) },
    { id: "citacao", remetenteTipo: enviada, conteudo: "ok", citacao: { origemId: "longa-recebida", tipoReferencia: "RESPOSTA", autor: "Contato de verificação 1", tipoConteudo: "TEXTO", previa: FRASE.repeat(3) } },
    { id: "longa-enviada", remetenteTipo: enviada, conteudo: FRASE.repeat(5) },
    { id: "curta-recebida", conteudo: "Oi" },
    { id: "curta-enviada", remetenteTipo: enviada, conteudo: "Tudo bem!" },
  ];
  const ultimas = mostruario.map((item, i) => mensagem(item, (mostruario.length - i) * 0.1));
  return [...enchimento, ...ultimas];
}

function paginaAntiga(): MensagemResposta[] {
  return Array.from({ length: 20 }, (_, i) => mensagem({
    id: `antiga-${i}`,
    atendimentoId: atendimentoAnterior,
    remetenteTipo: i % 2 ? enviada : "LEAD",
    conteudo: `Antiga ${i + 1}. ${FRASE}`,
  }, 6000 - i));
}

export interface OpcoesDaConversaLarga {
  v2?: boolean;
  /** A primeira página anuncia uma anterior, entregue só depois de `liberarAntigas()`. */
  comAntigas?: boolean;
  /** Troca o composer pela caixa de janela de 24h encerrada. */
  janelaFechada?: boolean;
}

export async function prepararConversaLarga(page: Page, opcoes: OpcoesDaConversaLarga = {}) {
  const { v2 = true, comAntigas = false, janelaFechada = false } = opcoes;
  const fixture = await prepararFrontendV2(page, {
    features: [...(v2 ? ["atendimentos_layout_v2"] : []), "informacoes_chatbot_historico"],
  });
  let liberarAntigas: () => void = () => {};
  const antigasLiberadas = new Promise<void>((ok) => { liberarAntigas = ok; });
  const recentes = paginaRecente();
  const antigas = paginaAntiga();

  await page.route("**/api/v1/atendimentos/*/mensagens*", async (rota) => {
    const cursor = new URL(rota.request().url()).searchParams.get("cursor");
    if (!cursor) {
      await rota.fulfill({ json: { mensagens: recentes, proximoCursor: comAntigas ? "anterior" : null } });
      return;
    }
    // Há sempre mais uma página anunciada (nunca entregue): o botão de anteriores não some,
    // e a medida de posição não se confunde com a altura dele.
    if (cursor !== "anterior") return;
    await antigasLiberadas;
    await rota.fulfill({ json: { mensagens: antigas, proximoCursor: "mais-antiga" } });
  });
  await page.route("**/api/v1/atendimentos/*/informacoes-do-chatbot*", (rota) => rota.fulfill({ json: {
    itens: [{ id: "cartao-1", atendimentoId: atendimentoAtual, origem: "AUTOMACAO", conteudo: "Resumo sintético coletado pela automação.", registradoEm: new Date(Date.now() - 1.55 * MINUTO).toISOString() }],
    proximoCursor: null,
  } }));
  await page.route("**/api/v1/atendimentos/configuracao-composer", (rota) => rota.fulfill({
    json: { tempoNotificacaoSegundos: 8, janelaAlbumFotosSegundos: 60 },
  }));
  await page.route("**/api/v1/ferias/vigentes", (rota) => rota.fulfill({ json: [] }));
  if (janelaFechada) {
    await page.route("**/api/v1/config/canal", (rota) => rota.fulfill({
      json: { exigeTemplateForaDaJanela: true, gerenciaTemplates: false },
    }));
    const antigo = new Date(Date.now() - 48 * 60 * MINUTO).toISOString();
    const cartao = { ...cartoesFixture[0], ultimaMensagemDoLeadEm: antigo };
    await page.route("**/api/v1/atendimentos/inbox*", (rota) => rota.fulfill({ json: { itens: [cartao], proximoCursor: null } }));
    await page.route("**/api/v1/atendimentos/*/estado", (rota) => rota.fulfill({
      json: { cartao, versao: 1, participantes: [], usuarioAtualEhResponsavel: true, usuarioAtualParticipa: false, podeEnviar: true },
    }));
  }
  await page.route(`${MIDIA}/**`, async (rota) => {
    const caminho = new URL(rota.request().url()).pathname;
    if (caminho.endsWith(".svg")) {
      await rota.fulfill({ contentType: "image/svg+xml", body:
        '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1200"><rect width="1600" height="1200" fill="#8fb4d9"/><circle cx="800" cy="600" r="560" fill="#2f5f8f"/></svg>' });
    } else if (caminho.endsWith(".webm")) {
      await rota.fulfill({ contentType: "video/webm", body: readFileSync(resolve("e2e/fixtures/video-ficha.webm")) });
    } else {
      await rota.fulfill({ status: 404 });
    }
  });
  return { ...fixture, liberarAntigas: () => liberarAntigas() };
}

export async function abrirConversa(page: Page) {
  await page.goto("/atendimentos");
  await page.getByRole("button").filter({ hasText: cartoesFixture[0].leadNome }).first().click();
  await page.locator('[data-mensagem-id="curta-enviada"]').waitFor();
  await page.waitForLoadState("networkidle");
}
