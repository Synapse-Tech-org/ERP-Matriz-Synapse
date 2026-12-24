import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { carregarRestricaoNumeros } from "../src/compartilhado/restricao-numeros.js";
import { canalLista } from "../src/conversa/envio-lista.js";
import { canalDeConversa } from "../src/conversa/envio-texto.js";
import { carregarPublicoConversa, numeroNoPublico } from "../src/conversa/publico.js";
import { registrarWebhookConversa } from "../src/conversa/webhook.js";
import { EntradaZApi } from "../src/conversa/z-api.js";
import { criarProvedorFollowup } from "../src/followup/provedores.js";

const numero = "5511999990001";
const outroNumero = "5511999990002";

test("conversa aceita lista ausente ou vazia sem tirar a protecao dos fluxos proativos", () => {
  for (const env of [{}, { AUTOMACAO_NUMEROS_TESTE: "" }, {
    AUTOMACAO_NUMEROS_TESTE: "  ", AUTOMACAO_RESTRICAO_NUMEROS_HABILITADA: "true",
  }]) {
    const { numeros, restricao } = carregarPublicoConversa(env);
    assert.equal(numeros, null);
    assert.equal(restricao.habilitada, false);
    assert.equal(numeroNoPublico(numeros, outroNumero), true);
    assert.equal(numeroNoPublico(numeros, "grupo@lid"), false);
    assert.deepEqual(carregarRestricaoNumeros(env), { habilitada: true, numeros: [] });
  }
});

test("lista preenchida continua opcional e configuracao invalida nao abre o publico", () => {
  assert.throws(() => carregarPublicoConversa({ AUTOMACAO_RESTRICAO_NUMEROS_HABILITADA: "" }), /RESTRICAO_AUTOMACAO_INVALIDA/);
  assert.throws(() => carregarPublicoConversa({ AUTOMACAO_NUMEROS_TESTE: "invalido" }), /NUMEROS_TESTE_AUTOMACAO_INVALIDOS/);
  const piloto = carregarPublicoConversa({ AUTOMACAO_NUMEROS_TESTE: numero });
  assert.equal(numeroNoPublico(piloto.numeros, numero), true);
  assert.equal(numeroNoPublico(piloto.numeros, outroNumero), false);

  const producao = carregarPublicoConversa({
    AUTOMACAO_RESTRICAO_NUMEROS_HABILITADA: "false", AUTOMACAO_NUMEROS_TESTE: numero,
  });
  assert.equal(producao.numeros, null);
  assert.equal(numeroNoPublico(producao.numeros, outroNumero), true);
  assert.equal(numeroNoPublico(producao.numeros, "grupo@lid"), false);
  assert.equal(numeroNoPublico(new Set(), outroNumero), false);
});

test("webhook Z-API sem lista ainda exige repasse autenticado e a instancia do filho", async () => {
  const app = Fastify();
  const recebidos: string[] = [];
  registrarWebhookConversa(app, () => ({
    token: "fixture",
    adaptador: new EntradaZApi("disbrel-teste"),
    numeros: carregarPublicoConversa({ AUTOMACAO_NUMEROS_TESTE: "" }).numeros,
    enfileirar: async (_, mensagem) => { recebidos.push(mensagem.telefone); return true; },
    registrarDescartes: async () => {},
  }));
  const headers = {
    "x-synapse-webhook-token": "fixture",
    "x-synapse-evento-id": "11111111-1111-4111-8111-111111111111",
  };
  const payload = { instanceId: "disbrel-teste", type: "ReceivedCallback", fromMe: false,
    messageId: "msg", momment: 1, phone: outroNumero, text: { message: "Oi" } };
  try {
    const enviar = (h: typeof headers, p: typeof payload) =>
      app.inject({ method: "POST", url: "/internal/v1/conversa/eventos", headers: h, payload: p });
    assert.equal((await enviar({ ...headers, "x-synapse-webhook-token": "incorreto" }, payload)).statusCode, 401);
    assert.equal((await enviar(headers, { ...payload, instanceId: "outro-filho" })).statusCode, 202);
    assert.equal((await enviar(headers, { ...payload, fromMe: true })).statusCode, 202);
    assert.deepEqual(recebidos, []);
    assert.equal((await enviar(headers, payload)).statusCode, 202);
    assert.deepEqual(recebidos, [outroNumero]);
  } finally { await app.close(); }
});

test("texto, lista e botoes da conversa na Z-API aceitam numero valido sem lista", async () => {
  const config = { tipo: "z-api", base: "https://provedor.invalid", token: "fixture", instancia: "fixture", clientToken: "fixture" } as const;
  const lista = { texto: "Escolha", titulo: "Atendentes", botao: "Ver", opcoes: [{ id: "a", titulo: "Equipe" }] };
  const chamadas: string[] = [];
  const api = { chamar: async (url: string) => { chamadas.push(url.split("/").at(-1)!); return { messageId: "confirmado" }; } };
  const publico = carregarPublicoConversa({});
  await assert.rejects(canalLista(config, api, new Set([numero])).enviar(outroNumero, lista), /NUMERO_NAO_PERMITIDO/);
  await assert.rejects(canalLista(config, api, publico.numeros).enviar("grupo@lid", lista), /NUMERO_NAO_PERMITIDO/);
  const pedido = { telefone: outroNumero, texto: "Escolha", botoes: [{ id: "a", titulo: "A" }, { id: "b", titulo: "B" }] };
  await assert.rejects(criarProvedorFollowup(config, api, carregarRestricaoNumeros({})).enviar(pedido), /NUMERO_NAO_PERMITIDO/);
  assert.equal(await canalDeConversa(config, api, publico.restricao).enviar(outroNumero, "Oi"), "confirmado");
  assert.equal(await canalLista(config, api, publico.numeros).enviar(outroNumero, lista), "confirmado");
  assert.equal(await criarProvedorFollowup(config, api, publico.restricao).enviar(pedido), "confirmado");
  assert.deepEqual(chamadas, ["send-text", "send-option-list", "send-button-actions"]);
});
