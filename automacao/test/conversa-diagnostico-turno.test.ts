import assert from "node:assert/strict";
import { test } from "node:test";
import { DiagnosticoTurno, lerDiagnosticoTurno } from "../src/conversa/diagnostico-turno.js";
import { ModeloDeAtendimento } from "../src/conversa/agente/modelo.js";
import { canalDeConversa } from "../src/conversa/envio-texto.js";
import { HttpJson } from "../src/followup/http.js";

const config = { modeloRouter:"router", modeloTriagem:"triagem", modeloInstitucional:"institucional",
  global:"PROMPT PRIVADO", router:"Classifique", triagem:"Responda", institucional:"Consulte a FAQ",
  contexto:"CONTEXTO PRIVADO", contextoInstitucional:"CONTEXTO DA FAQ" };
const contexto = { faq:[], equipe:[] };

test("registra repeticao na resposta do modelo antes de um unico POST Z-API, sem guardar o texto", async () => {
  const entrada = "ENTRADA PRIVADA";
  const texto = "Oi! Sou o Marcos, da Disbrel. Como posso ajudar?\nOi! Sou o Marcos, da Disbrel. Como posso ajudar?";
  const req = "req_1234567890abcdef1234567890abcdef";
  const diagnostico = new DiagnosticoTurno();
  const modelos = new HttpJson(5000, async (_url, init) => {
    const pedido = JSON.parse(String(init?.body));
    const msg = pedido.model === "router" ? "TRIAGEM_OU_TRANSFERENCIA" : texto;
    const json = JSON.stringify({ choices:[{finish_reason:"stop",message:{content:msg}}],
      id:"chatcmpl-1234567890abcdef" });
    const encode = new TextEncoder();
    return new Response(new ReadableStream({
      start(c) { c.enqueue(encode.encode(json.slice(0, 20))); c.enqueue(encode.encode(json.slice(20))); c.close(); },
    }), {headers:{"x-request-id":req}});
  });
  const agente = new ModeloDeAtendimento(modelos,"https://modelo.invalid","TOKEN PRIVADO");
  const resposta = await agente.responder(config,entrada,[{type:"human",content:entrada},
    {type:"ai",content:"MEMORIA PRIVADA"}],contexto,undefined,undefined,diagnostico);
  assert.ok("texto" in resposta);
  let envios = 0;
  const canal = canalDeConversa({tipo:"z-api",base:"https://z-api.invalid",instancia:"fixture",token:"fixture",clientToken:""},
    new HttpJson(5000,async (_url, init) => {
      envios++;
      assert.equal(JSON.parse(String(init?.body)).message,texto);
      return Response.json({messageId:"id-nao-guardar"});
    }), {habilitada:false,numeros:[]});
  diagnostico.envio(resposta.texto);
  await canal.enviar("5554999999999",resposta.texto,({tentativas,http,duracaoMs}) =>
    diagnostico.registrar("ENVIO_HTTP",{tentativas,http,duracaoMs}));
  assert.equal(envios,1);
  const eventos = diagnostico.eventos();
  const pedidos = eventos.filter(e => e.fase==="MODELO_PEDIDO");
  assert.deepEqual(pedidos.map(e => [e.caminho,e.medidas.historicoCliente,e.medidas.historicoIa,e.medidas.historicoIgualEntrada]),
    [["OPENAI_ROUTER",0,0,0],["OPENAI_TRIAGEM",1,1,1]]);
  assert.deepEqual(eventos.filter(e => e.fase==="MODELO_HTTP").map(e =>
    [e.medidas.tentativas,e.medidas.partesJson,e.requisicaoOpenAi]),[[1,2,req],[1,2,req]]);
  const retorno = eventos.find(e => e.fase==="MODELO_RETORNO" && e.caminho==="OPENAI_TRIAGEM");
  assert.equal(retorno?.medidas.frasesRepetidas,2);
  assert.equal(retorno?.medidas.perguntas,2);
  assert.equal(eventos.find(e => e.fase==="ENVIO")?.medidas.igualAoModelo,1);
  assert.equal(eventos.find(e => e.fase==="ENVIO_HTTP")?.medidas.tentativas,1);
  assert.doesNotMatch(JSON.stringify(eventos), /ENTRADA PRIVADA|MEMORIA PRIVADA|CONTEXTO PRIVADO|TOKEN PRIVADO|5554999999999|id-nao-guardar|Marcos/);
  assert.doesNotMatch(JSON.stringify(lerDiagnosticoTurno(eventos)), /PROMPT PRIVADO/);
});

test("429 nao dispara retry do POST; circuito aberto registra zero chamadas reais", async () => {
  let chamadas = 0;
  const http = new HttpJson(5000,async () => {
    chamadas++;
    return Response.json({}, {status:429});
  });
  const diagnostico = new DiagnosticoTurno();
  const agente = new ModeloDeAtendimento(http,"https://modelo.invalid","fixture");
  for (let i=0;i<5;i++)
    await assert.rejects(agente.responder(config,"oi",[],contexto,undefined,undefined,diagnostico),/OPENAI_ROUTER_HTTP_429/);
  await assert.rejects(agente.responder(config,"oi",[],contexto,undefined,undefined,diagnostico));
  assert.equal(chamadas,5);
  assert.deepEqual(diagnostico.eventos().filter(e => e.fase==="MODELO_HTTP").map(e => [e.medidas.tentativas,e.medidas.http]),
    [[1,429],[1,429],[1,429],[1,429],[1,429],[0,0]]);
});

test("leitura de telemetria rejeita campos livres, valores invalidos e IDs fora do contrato", () => {
  assert.deepEqual(lerDiagnosticoTurno([
    {fase:"MODELO_HTTP",desdeInicioMs:42,caminho:"OPENAI_ROUTER",medidas:{tentativas:1,http:"200",cpf:123},
      requisicaoOpenAi:"telefone-nao-e-id",mensagem:"segredo"},
    {fase:"NAO_PUBLICA",desdeInicioMs:1,medidas:{}},
  ]),[{fase:"MODELO_HTTP",desdeInicioMs:42,caminho:"OPENAI_ROUTER",medidas:{tentativas:1}}]);
});
