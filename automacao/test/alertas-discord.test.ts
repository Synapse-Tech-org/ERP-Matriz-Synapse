import assert from "node:assert/strict";
import test from "node:test";
import { destinoDiscord, notificarDiscord } from "../src/operacao/alertas-discord.js";
import { idExecucaoOrigem, recuperacaoIncidente } from "../src/operacao/incidentes.js";

const caminho = "/api/webhooks/123456789012345678/" + "x".repeat(36);
const url = destinoDiscord("https://discord.com" + caminho)!;

test("EV99 valida o destino e nao permite redirecionamentos nem hosts alternativos", async () => {
  assert.equal(url.search, "?wait=true");
  for (const base of ["http://discord.com", "https://discord.com.example.test", "https://user@discord.com", "https://discord.com:444"])
    assert.equal(destinoDiscord(base + caminho), undefined);
  for (const sufixo of ["?wait=false", "#frag", "/outra-rota"])
    assert.equal(destinoDiscord("https://discord.com" + caminho + sufixo), undefined);
  const resposta = await notificarDiscord(url, "teste", 1, async (destino, opcoes) => {
    assert.equal(destino, url);
    assert.equal(opcoes?.redirect, "error");
    assert.deepEqual(JSON.parse(String(opcoes?.body)), { content: "teste", allowed_mentions: { parse: [] } });
    return new Response("{}", {status:200});
  });
  assert.deepEqual(resposta, { estado: "NOTIFICADO", aguardar: 0 });
});

test("EV99 so permite nova tentativa automatica se Discord respondeu 429, com limite", async () => {
  const http = (status: number, retry = "75") => async () =>
    new Response(null, {status, headers: {"Retry-After": retry}});
  assert.deepEqual(await notificarDiscord(url, "teste", 1, http(429)), {estado:"PENDENTE",aguardar:75});
  assert.equal((await notificarDiscord(url, "teste", 3, http(429))).estado, "RECUSADO");
  assert.equal((await notificarDiscord(url, "teste", 1, http(404))).estado, "RECUSADO");
  assert.equal((await notificarDiscord(url, "teste", 1, http(502))).estado, "INCERTO");
  assert.equal((await notificarDiscord(url, "teste", 1, async () => {
    throw new Error("timeout");
  })).estado, "INCERTO");
});

test("EV99 diferencia conciliacao de registro, envio incerto e falha de configuracao", () => {
  assert.equal(recuperacaoIncidente("ENVIADO_REGISTRO_CRM_PENDENTE"), "RECONCILIAR_SOMENTE_REGISTRO_CRM");
  assert.equal(recuperacaoIncidente("ENVIO_INCERTO"), "CONFERIR_COMPROVANTE_SEM_REENVIAR");
  assert.equal(recuperacaoIncidente("FALHA_CONFIGURACAO"), "INVESTIGAR_CAUSA_ANTES_DE_REPETIR");
  assert.equal(idExecucaoOrigem("conversa-agente", "id"), "ia_id");
});
