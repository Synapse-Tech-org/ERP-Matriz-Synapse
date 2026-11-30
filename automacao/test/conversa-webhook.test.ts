import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { EntradaEvolution } from "../src/conversa/evolution.js";
import type { MensagemRecebida } from "../src/conversa/entrada.js";
import { registrarWebhookConversa, rotaConversa } from "../src/conversa/webhook.js";
import { criarTurnoWebhook, idEntradaCrm } from "../src/conversa/agente/turno-webhook.js";
import { ModeloDeAtendimento } from "../src/conversa/agente/modelo.js";
import { chavesPrompt } from "../src/conversa/agente/prompts.js";
import type { TransporteJson } from "../src/followup/http.js";

const telefone = "5511999990001";
const headers = { "x-synapse-evento-id": "11111111-1111-4111-8111-111111111111", "x-synapse-webhook-token": "fixture" };
const payload = {
  event: "messages.upsert", instance: "hml",
  data: { key: { id: "m1", fromMe: false, remoteJid: telefone + "@s.whatsapp.net" }, messageTimestamp: 12345, message: { conversation: "oi" } },
};
const adaptador = new EntradaEvolution("hml");
const [mensagem] = adaptador.normalizar(payload);
assert.ok(mensagem);

test("vinculo usa o ID exato registrado por cada tradutor do CRM", () => {
  assert.equal(idEntradaCrm(mensagem!), "canal:a7da13f2176ea498326ee8a081e3b25f604e513cdd2e5144cf806a4f590d3431");
  assert.equal(idEntradaCrm({...mensagem!, provedor:"z-api"}), "canal:04bbaa6bc0837715accfb066df3374adad8e7c5b0d3c23ac33d9c7b5ef1a1225");
  assert.equal(idEntradaCrm({...mensagem!, provedor:"meta"}), "m1");
});

function simular(opcao = "") {
  const passos: string[] = [];
  let leituras = 0;
  const http: TransporteJson = { chamar: async (url, cabecalhos, corpo) => {
    assert.equal(cabecalhos["X-Synapse-Token"], "interno");
    if (url.includes("mensagens-recebidas/atendimento")) {
      leituras++;
      assert.equal(new URL(url).searchParams.get("idExterno"), idEntradaCrm(mensagem!));
      return { ativo:true, status:opcao==="assumido" && leituras>1 ? "EM_ATENDIMENTO" : "EM_IA", atendimentoId:"at1" };
    }
    if (url.endsWith("/faq/ativas") || url.endsWith("/atendentes/disponiveis")) return [];
    if (url.endsWith("/automation-config")) return {parametros:[{chave:"transferencia.por_lista",valor:"true"}]};
    if (url.endsWith("/at1/envios-automacao/reservas")) {
      passos.push("reserva");
      return { atendimentoId:"at1", ...corpo as object, novaReserva:opcao!=="reservado" };
    }
    if (url.endsWith("/at1/mensagens-enviadas")) {
      passos.push("registro");
      assert.deepEqual(corpo,{wamid:"aceite",tipo:"TEXTO",conteudo:"resposta fixture",chaveDeEnvio:"conversa:job",
        origemTipo:"RESPOSTA_IA",origemExecucaoId:"ia_job"});
      if (opcao==="registro indisponivel") throw new Error();
      return {};
    }
    throw new Error("ROTA_INESPERADA");
  }};
  const modelo = new ModeloDeAtendimento({chamar:async () => {
    const saida = passos.includes("modelo") ? "resposta fixture" : "DUVIDA_INSTITUCIONAL";
    passos.push("modelo");
    return {choices:[{message:{content:saida},finish_reason:"stop"}]};
  }}, "https://modelo.invalid", "fixture");
  const processar = criarTurnoWebhook({SYNAPSE_TOKEN_INTERNO:"interno"}, {
    http, modelo:"fixture", memoria:{historico:async () => [],registrarTurno:async () => { passos.push("memoria"); }},
    agente:{ modelo, prompts:{listarPrompts:async () => Object.values(chavesPrompt).map(chave=>({chave,valor:"prompt fixture"}))},
      canal:{enviar:async n => { assert.equal(n, telefone); passos.push("canal"); return "aceite"; }} },
  });
  return {passos,processar};
}

test("repasse autenticado e repetido: um turno por identidade, reserva antes do envio e registro depois", async t => {
  const app = Fastify();
  t.after(() => app.close());
  const pendentes = new Map<string, MensagemRecebida>();
  let disponivel = true;
  registrarWebhookConversa(app, () => ({ numeros:new Set([telefone]), token:"fixture", adaptador,
    enfileirar:async (id,m) => { if (!disponivel) throw new Error(); pendentes.set(id,m); } }));
  const enviar = (dados:object, h = headers) => app.inject({method:"POST",url:rotaConversa,headers:h,payload:dados});
  assert.equal((await enviar(payload,{...headers,"x-synapse-webhook-token":"errado"})).statusCode,401);
  assert.equal((await enviar(payload,{...headers,"x-synapse-evento-id":"invalido"})).statusCode,400);
  for (const key of [{...payload.data.key,fromMe:true}, {...payload.data.key,remoteJid:"5511999990002@s.whatsapp.net"}])
    assert.equal((await enviar({...payload,data:{...payload.data,key}})).statusCode,202);
  assert.equal(pendentes.size,0);
  disponivel = false;
  assert.equal((await enviar(payload)).statusCode,503);
  disponivel = true;
  assert.equal((await enviar(payload)).statusCode,202);
  assert.equal((await enviar(payload,{...headers,"x-synapse-evento-id":"22222222-2222-4222-8222-222222222222"})).statusCode,202);
  assert.equal(pendentes.size,1);
  const {passos,processar} = simular();
  for (const m of pendentes.values()) assert.equal(await processar("job",m),"ENVIADO_E_REGISTRADO");
  assert.deepEqual(passos,["modelo","modelo","reserva","canal","registro","memoria"]);
});

test("nao envia se a equipe assumiu ou a reserva existe; aceite com CRM indisponivel nao repete o envio", async () => {
  for (const [opcao,codigo,envios] of [
    ["assumido","ATENDIMENTO_MUDOU",0],["reservado","RESERVA_NAO_CONCEDIDA",0],
    ["registro indisponivel","ENVIADO_REGISTRO_CRM_PENDENTE",1],
  ] as const) {
    const {passos,processar} = simular(opcao);
    await assert.rejects(processar("job",mensagem!),new RegExp(codigo));
    assert.equal(passos.filter(p=>p==="canal").length,envios);
  }
});
