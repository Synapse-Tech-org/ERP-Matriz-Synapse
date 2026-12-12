import assert from "node:assert/strict";
import test from "node:test";
import { ModeloDeAtendimento } from "../src/conversa/agente/modelo.js";
import { chavesPrompt } from "../src/conversa/agente/prompts.js";
import { criarTurnoWebhook } from "../src/conversa/agente/turno-webhook.js";
import { FalhaIntegracao, type TransporteJson } from "../src/followup/http.js";
import type { MensagemRecebida } from "../src/conversa/entrada.js";

const cfg = {modeloRouter:"router",modeloTriagem:"triagem",modeloInstitucional:"faq",router:"Classifique",
  global:"Regra geral",triagem:"Oriente o cliente",institucional:"FAQ",contexto:"Contexto",contextoInstitucional:"FAQ"};
function simularModelo(tipo: "texto"|"ferramenta") {
  const pedidos: Record<string,unknown>[] = [];
  const modelo = new ModeloDeAtendimento({async chamar(_url,_headers,corpo) {
    const p = corpo as Record<string,unknown>;
    pedidos.push(p);
    if (p.model==="router") return {choices:[{finish_reason:"stop",message:{content:"TRIAGEM_OU_TRANSFERENCIA"}}]};
    return tipo==="ferramenta"
      ? {choices:[{finish_reason:"tool_calls",message:{tool_calls:[{type:"function",
          function:{name:"transferir_atendimento",arguments:JSON.stringify({atendenteId:null})}}]}}]}
      : {choices:[{finish_reason:"stop",message:{content:"Qual equipamento voce procura?"}}]};
  }},"https://modelo.invalid","fixture");
  return {modelo,pedidos};
}

test("triagem usa o prompt e nome salvos sem acrescentar regras de coleta", async () => {
  const {modelo,pedidos} = simularModelo("texto");
  const prompts = {async listarPrompts() {
    return [...Object.values(chavesPrompt).map(chave=>({chave,valor:chave===chavesPrompt.triagem
      ? "ORIENTACAO EDITAVEL DO PAINEL" : "fixture"})),{chave:"ia.perfil.nome",valor:"Nome escolhido no painel"}];
  }};
  await modelo.responderComBanco(prompts,cfg,"Quero falar com alguem",[],{faq:[],equipe:[]},
    undefined,async () => assert.fail("o modelo de teste so responde texto"));
  const corpo = JSON.stringify(pedidos[1]);
  assert.match(corpo,/ORIENTACAO EDITAVEL DO PAINEL/);
  assert.match(corpo,/Nome escolhido no painel/);
  assert.doesNotMatch(corpo,/CPF|Fluxo obrigatorio|compra ou precisa de suporte|"necessidade"/);
  assert.ok("tools" in pedidos[1]!);
});

function turnoDeTeste(opcao: "conflito"|"fila"|"replay"|"outro409") {
  const chamadas:string[] = [];
  const envios:string[] = [];
  const modelo = simularModelo("ferramenta").modelo;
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
    handoffCrm:true,http,modelos:cfg,
    agente:{modelo,canal:{async enviar(_telefone,texto){envios.push(texto); return "wa";}},
      prompts:{async listarPrompts(){return Object.values(chavesPrompt).map(chave=>({chave,valor:"fixture"}));}}},
    memoria:{async historico(){return [];},async registrarTurno(){},async resetar(){assert.fail("reset nao esperado");}},
  });
  const m:MensagemRecebida = { provedor:"z-api",instancia:"z",telefone:"5511999990001",
    mensagemId:"m1",mensagemRespondidaId:null,conteudo:{tipo:"texto",texto:"Quero falar com um atendente"} };
  return {turno:()=>turno("execucao",m),chamadas,envios};
}

test("conflito de setor avisa sem atribuir ou enfileirar", async () => {
  const t = turnoDeTeste("conflito");
  assert.equal(await t.turno(),"TRANSFERENCIA_FALHA_COM_AVISO");
  assert.deepEqual(t.chamadas,[]);
  assert.equal(t.envios.length,1);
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
