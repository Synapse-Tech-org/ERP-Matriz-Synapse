import assert from "node:assert/strict";
import test from "node:test";
import { ModeloDeAtendimento } from "../src/conversa/agente/modelo.js";
import { prepararJornadaConsultiva } from "../src/conversa/agente/jornada-consultiva.js";
import { chavesPrompt } from "../src/conversa/agente/prompts.js";
import { criarTurnoWebhook } from "../src/conversa/agente/turno-webhook.js";
import { FalhaIntegracao, type TransporteJson } from "../src/followup/http.js";
import type { MensagemRecebida } from "../src/conversa/entrada.js";
import { DiagnosticoTurno, lerDiagnosticoTurno } from "../src/conversa/diagnostico-turno.js";

const cpf = "529.982.247-25";
const cfg = {modeloRouter:"router",modeloTriagem:"triagem",modeloInstitucional:"faq",router:"Classifique",
  global:"Regra geral",triagem:"Oriente o cliente",institucional:"FAQ",contexto:"Contexto",contextoInstitucional:"FAQ"};
function simularModelo(tipo: "texto"|"ferramenta", necessidade = "cervejeira") {
  const pedidos: Record<string,unknown>[] = [];
  const modelo = new ModeloDeAtendimento({async chamar(_url,_headers,corpo) {
    const p = corpo as Record<string,unknown>;
    pedidos.push(p);
    if (p.model==="router") return {choices:[{finish_reason:"stop",message:{content:"TRIAGEM_OU_TRANSFERENCIA"}}]};
    return tipo==="ferramenta"
      ? {choices:[{finish_reason:"tool_calls",message:{tool_calls:[{type:"function",
          function:{name:"transferir_atendimento",arguments:JSON.stringify({atendenteId:null,necessidade})}}]}}]}
      : {choices:[{finish_reason:"stop",message:{content:"Qual equipamento voce procura?"}}]};
  }},"https://modelo.invalid","fixture");
  return {modelo,pedidos};
}

test("sem CPF a triagem apenas conversa e o router nao recebe os dados de historico", async () => {
  const {modelo,pedidos} = simularModelo("texto");
  const historico = [{type:"human",content:"Gostaria de comprar um produto"}];
  const consultiva = prepararJornadaConsultiva("oi",historico);
  await modelo.responder(cfg,consultiva.falaAtual,consultiva.memoria,{faq:[],equipe:[],consultiva},
    async () => assert.fail("nao transfere sem CPF"));
  assert.equal("tools" in pedidos[1]!,false);
  assert.doesNotMatch(JSON.stringify(pedidos[0]),/Gostaria/);
  assert.match(JSON.stringify(pedidos[1]),/Quando entender a necessidade, pergunte o CPF/);
});

test("CPF fica mascarado e transferencia exige necessidade literal especifica", async () => {
  const s = simularModelo("ferramenta");
  const historico = [{type:"human",content:"Procuro uma cervejeira"}];
  const consultiva = prepararJornadaConsultiva("Meu CPF: "+cpf,historico);
  assert.equal(consultiva.cpfNesteTurno,true);
  assert.equal(prepararJornadaConsultiva("529.982.247-24",[]).cpfInformado,false);
  const diagnostico = new DiagnosticoTurno();
  let chamadas = 0;
  await s.modelo.responder(cfg,consultiva.falaAtual,consultiva.memoria,{faq:[],equipe:[],consultiva},
    async () => { chamadas++; },undefined,diagnostico);
  assert.equal(chamadas,1);
  assert.doesNotMatch(JSON.stringify(s.pedidos),/529|982|247-25/);
  const publico = lerDiagnosticoTurno(diagnostico.eventos());
  assert.ok(publico.find(e=>e.pedido)?.pedido?.mensagens.length);
  assert.doesNotMatch(JSON.stringify(publico),/Regra geral|Procuro uma cervejeira/);
  assert.match(JSON.stringify(lerDiagnosticoTurno(diagnostico.eventos(),true)),/Regra geral/);
  assert.doesNotMatch(JSON.stringify(diagnostico.eventos()),/Procuro uma cervejeira|529\.982/);

  const generica = simularModelo("ferramenta","entendi, preciso comprar um produto");
  const j = prepararJornadaConsultiva("entendi, preciso comprar um produto",[{type:"human",content:"[documento omitido]",cpfInformado:true}]);
  const r = await generica.modelo.responder(cfg,j.falaAtual,j.memoria,{faq:[],equipe:[],consultiva:j},
    async () => assert.fail("necessidade generica nao autoriza transferencia"));
  assert.ok("texto" in r);
  assert.match(r.texto,/Qual produto/);
});

function turnoDeTeste(opcao: "conflito"|"fila"|"replay"|"outro409"|"texto") {
  const chamadas:string[] = [];
  const envios:string[] = [];
  const memoria:unknown[][] = [];
  const modelo = simularModelo(opcao==="texto" ? "texto" : "ferramenta").modelo;
  const http:TransporteJson = {async chamar(url,_headers,corpo,observar) {
    if (url.includes("/mensagens-recebidas/atendimento?")) return {ativo:true,atendimentoId:"at",status:"EM_IA"};
    if (url.endsWith("/automation-config")) return {parametros:[
      {chave:"transferencia.por_lista",valor:"false"},
      {chave:"ia.distribuicao.fila_aguardando_humano",valor:"true"},
      ...(opcao==="conflito" ? [
        {chave:"ia.distribuicao.por_setor",valor:"true"},{chave:"ia.distribuicao.atendente_vinculado",valor:"true"},
      ] : []),
    ]};
    if (url.endsWith("/faq/ativas") || url.endsWith("/mensagens-sistema") || url.endsWith("/atendentes/disponiveis")) return [];
    if (url.endsWith("/transferir-proximo-humano")) {
      chamadas.push("transferir");
      throw new FalhaIntegracao(opcao==="outro409" ? "HTTP_409_SEM_ATENDENTE_ELEGIVEL" : "HTTP_409_SEM_ATENDENTE_ONLINE",409);
    }
    if (url.endsWith("/aguardar-atendente")) {
      chamadas.push("aguardar");
      observar?.({http:202,tentativas:1,partesJson:1,duracaoMs:0});
      return {resultado:"AGUARDANDO",atendimentoId:"at",primeiraVez:opcao!=="replay",
        dentroDoExpediente:true,aguardandoDesde:"2026-12-12T21:00:00Z"};
    }
    if (url.endsWith("/envios-automacao/reservas")) return {atendimentoId:"at",novaReserva:true,...corpo as object};
    if (url.endsWith("/mensagens-enviadas")) return {};
    assert.fail("rota inesperada: "+url);
  }};
  const turno = criarTurnoWebhook({SYNAPSE_TOKEN_INTERNO:"fixture"},{
    jornadaConsultiva:true,http,modelos:cfg,
    agente:{modelo,canal:{async enviar(_telefone,texto){envios.push(texto); return "wa";}},
      prompts:{async listarPrompts(){return Object.values(chavesPrompt).map(chave=>({chave,valor:"fixture"}));}}},
    memoria:{async historico(){return [{type:"human",content:"Preciso de uma cervejeira"}];},
      async registrarTurno(...args){memoria.push(args);},async resetar(){assert.fail("reset nao esperado");}},
  });
  const m:MensagemRecebida = { provedor:"z-api",instancia:"z",telefone:"5511999990001",
    mensagemId:"m1",mensagemRespondidaId:null,conteudo:{tipo:"texto",texto:cpf} };
  return {turno:()=>turno("execucao",m),chamadas,envios,memoria};
}

test("conflito de setor avisa sem atribuir e sem salvar CPF na memoria", async () => {
  const t = turnoDeTeste("conflito");
  assert.equal(await t.turno(),"TRANSFERENCIA_FALHA_COM_AVISO");
  assert.deepEqual(t.chamadas,[]);
  assert.equal(t.envios.length,1);
  assert.equal(t.memoria[0]?.[1],"[documento omitido]");
  assert.equal(t.memoria[0]?.[3],true);
  assert.doesNotMatch(JSON.stringify(t.memoria),/529\.982/);
});

test("apenas 409 sem online pede fila, e somente primeira entrada avisa", async () => {
  const f = turnoDeTeste("fila");
  assert.equal(await f.turno(),"TRANSFERENCIA_FILA_ACEITA");
  assert.deepEqual(f.chamadas,["transferir","aguardar"]);
  assert.match(f.envios[0]!,/entrou na fila/);
  const r = turnoDeTeste("replay");
  assert.equal(await r.turno(),"TRANSFERENCIA_FILA_ACEITA");
  assert.deepEqual(r.envios,[]);
  const o = turnoDeTeste("outro409");
  assert.equal(await o.turno(),"TRANSFERENCIA_FALHA_COM_AVISO");
  assert.deepEqual(o.chamadas,["transferir"]);
});
