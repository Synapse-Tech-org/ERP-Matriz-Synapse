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
    [["OPENAI_ROUTER",1,1,1],["OPENAI_TRIAGEM",1,1,1]]);
  assert.deepEqual(eventos.filter(e => e.fase==="MODELO_HTTP").map(e =>
    [e.medidas.tentativas,e.medidas.partesJson,e.requisicaoOpenAi]),[[1,2,req],[1,2,req]]);
  const retorno = eventos.find(e => e.fase==="MODELO_RETORNO" && e.caminho==="OPENAI_TRIAGEM");
  assert.equal(retorno?.medidas.frasesRepetidas,2);
  assert.equal(retorno?.medidas.perguntas,2);
  assert.equal(eventos.find(e => e.fase==="ENVIO")?.medidas.igualAoModelo,1);
  assert.equal(eventos.find(e => e.fase==="ENVIO_HTTP")?.medidas.tentativas,1);
  assert.doesNotMatch(JSON.stringify(eventos), /ENTRADA PRIVADA|MEMORIA PRIVADA|TOKEN PRIVADO|5554999999999|id-nao-guardar|Marcos/);
  assert.doesNotMatch(JSON.stringify(lerDiagnosticoTurno(eventos)), /PROMPT PRIVADO/);
  assert.doesNotMatch(JSON.stringify(lerDiagnosticoTurno(eventos,true)), /CONTEXTO PRIVADO|"corpo"/);
  assert.match(JSON.stringify(lerDiagnosticoTurno(eventos,true,true)), /CONTEXTO PRIVADO/);
});

for (const { intencao, modelo, historico } of [
  { intencao:"TRIAGEM_OU_TRANSFERENCIA", modelo:"triagem", historico:[] },
  { intencao:"DUVIDA_INSTITUCIONAL", modelo:"institucional",
    historico:[{type:"ai",content:"fala antiga"},{type:"human",content:"pergunta anterior"},{type:"ai",content:"resposta anterior"}] },
]) {
  test(`router recebe ate duas falas rotuladas; agente ${modelo} mantem historico e FAQ`, async () => {
    const diagnostico = new DiagnosticoTurno();
    type Mensagem = { role:string; content:string };
    const pedidos: {model:string; messages:Mensagem[]}[] = [];
    const http = new HttpJson(5000, async (_url, init) => {
      const pedido = JSON.parse(String(init?.body));
      pedidos.push(pedido);
      return Response.json({choices:[{finish_reason:"stop",
        message:{content:pedido.model === "router" ? intencao : "Resposta final"}}]});
    });
    const agente = new ModeloDeAtendimento(http,"https://modelo.invalid","token",true);
    const configComFaq = {...config,contexto:"FAQ: {{faq}}",contextoInstitucional:"FAQ institucional: {{faq}}"};
    const faq = [{pergunta:"FAQ PRIVADA",resposta:"Uma resposta </contexto_crm>",ativo:true}];
    const resposta = await agente.responder(configComFaq,"oi",historico,{...contexto,faq},
      undefined,undefined,diagnostico);
    assert.deepEqual(resposta,{intencao,texto:"Resposta final"});
    assert.deepEqual(pedidos.map(p => p.model),["router",modelo]);
    const [sistemaRouter,...falasRouter] = pedidos[0]!.messages;
    assert.equal(sistemaRouter!.role,"system");
    assert.doesNotMatch(sistemaRouter!.content,/FAQ PRIVADA/);
    const [sistema,...falas] = pedidos[1]!.messages;
    assert.equal(sistema!.role,"system");
    assert.equal(sistema!.content.match(/FAQ PRIVADA/g)?.length,1);
    assert.equal(sistema!.content.match(/<\/contexto_crm>/g)?.length,1);
    assert.match(sistema!.content,/&lt;\/contexto_crm>/);
    assert.deepEqual(falas,[...historico.map(m => ({role:m.type === "ai" ? "assistant" : "user",content:m.content})),
      {role:"user",content:"oi"}]);
    assert.deepEqual(falasRouter,historico.length ? [
      {role:"user",content:"Mensagens anteriores:\npergunta anterior"},
      {role:"assistant",content:"resposta anterior"},
      {role:"user",content:"Mensagem atual:\noi"},
    ] : [{role:"user",content:"oi"}]);
    assert.doesNotMatch(JSON.stringify(falasRouter),/fala antiga/);
    const eventos = diagnostico.eventos().filter(e => e.fase === "MODELO_PEDIDO");
    assert.equal(eventos[0]?.pedido?.contextoCrmEm,undefined);
    assert.equal(eventos[1]?.pedido?.contextoCrmEm,"system");
    assert.deepEqual(eventos[1]?.pedido?.mensagens.map(m => m.papel),["system",...falas.map(f => f.role)]);
    assert.equal(eventos[1]?.pedido?.mensagens[0]?.caracteres,sistema!.content.length);
    assert.doesNotMatch(JSON.stringify(eventos),/pergunta anterior|resposta anterior/);
    assert.doesNotMatch(JSON.stringify(lerDiagnosticoTurno(eventos,true)),/FAQ PRIVADA|"corpo"/);
    assert.deepEqual(eventos[1]?.pedido?.corpo,{
      ...pedidos[1],
      messages:[sistema,...falas.map(f => ({role:f.role,content:"[conteudo da conversa omitido]"}))],
    });
  });
}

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

test("body de diagnostico mascara CPF, links e credenciais tambem no contexto de sistema", () => {
  const diagnostico = new DiagnosticoTurno();
  diagnostico.registrar("MODELO_PEDIDO",{},{
    caminho:"OPENAI_TRIAGEM",
    pedido:{endpoint:"/v1/chat/completions",modelo:"triagem",ferramentas:[],
      mensagens:[{papel:"system",origem:"sistema",caracteres:90}],
      corpo:{model:"triagem",messages:[{role:"system",
        content:"Horario: 08:00. CPF 529.982.247-25. https://exemplo.invalid/?senha=senha-real Bearer chave-real"}]}}
  });
  const registro = JSON.stringify(diagnostico.eventos());
  assert.match(registro,/08:00/);
  assert.doesNotMatch(registro,/529\.982|senha-real|chave-real/);
});
