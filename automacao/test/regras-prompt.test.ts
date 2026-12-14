import assert from "node:assert/strict";
import test from "node:test";
import { chavesPrompt } from "../src/conversa/agente/prompts.js";
import { ModeloDeAtendimento } from "../src/conversa/agente/modelo.js";
import { chavesRegrasPrompt as chaves, instrucoesDaResposta, lerRegrasPrompt,
  type EstadoOperacionalPrompt, type RegraPrompt } from "../src/conversa/agente/regras-prompt.js";

const textos = Object.fromEntries(Object.keys(chaves).map(regra => [regra,regra])) as
  Record<RegraPrompt,string>;
const estado = {
  primeira_mensagem:false, apresentar_assistente_virtual:false, informar_precos_da_base:false,
  expediente_aberto:false, encaminhamento_fora_expediente_ativo:false, atendentes_disponiveis:0, tem_historico:true,
};
const contexto = {institucional:false,transferencia:false,setor:false,resumo:false};

test("regras de expediente seguem a prioridade anterior e nunca entram no institucional", () => {
  const avaliar = (estadoTurno: EstadoOperacionalPrompt = estado) =>
    instrucoesDaResposta(textos,{...contexto,estado:estadoTurno});
  assert.deepEqual(avaliar(),["confirmarTransferencia","foraComHistorico"]);
  assert.deepEqual(avaliar({...estado,encaminhamento_fora_expediente_ativo:true}),
    ["confirmarTransferencia","foraComEncaminhamento"]);
  assert.deepEqual(avaliar({...estado,expediente_aberto:true,menu_setores_habilitado:true}),
    ["confirmarTransferencia","escolhaSetor"]);
  assert.deepEqual(avaliar({...estado,tem_historico:false}),["confirmarTransferencia","semEquipe"]);
  assert.deepEqual(instrucoesDaResposta(textos,{...contexto,estado,institucional:true}),["confirmarTransferencia"]);
  const descarta = lerRegrasPrompt([{chave:chaves.foraComHistorico,valor:"  "},{chave:chaves.semEquipe,valor:"Nao cai aqui"}]);
  assert.deepEqual(instrucoesDaResposta(descarta,{...contexto,estado}),[]);
});

test("saudacao, apresentacao e precos respeitam seu proprio contexto", () => {
  const frases = {...textos,saudacao:"Abra com {{saudacao_inicial}}"};
  assert.deepEqual(instrucoesDaResposta(frases,{...contexto,institucional:true,saudacao:"Boa tarde",
    estado:{...estado,primeira_mensagem:true,apresentar_assistente_virtual:true,informar_precos_da_base:true}}),
  ["apresentar","precos","confirmarTransferencia","Abra com Boa tarde"]);
  assert.deepEqual(instrucoesDaResposta(frases,{...contexto,institucional:true,
    estado:{...estado,apresentar_assistente_virtual:true}}),["confirmarTransferencia"]);
});

test("a alteracao e o vazio salvos valem na proxima chamada do router e da triagem", async () => {
  type Pedido = {model:string;messages:{role:string;content:string}[]};
  const pedidos: Pedido[] = [];
  const agente = new ModeloDeAtendimento({async chamar(_url,_headers,body) {
    const pedido = body as Pedido;
    pedidos.push(pedido);
    return {choices:[{finish_reason:"stop",message:{content:pedido.model === "router"
      ? '{"intencao":"TRIAGEM_OU_TRANSFERENCIA"}' : "Resposta de teste"}}]};
  }},"https://modelo.invalid","fixture",true,true);
  const salvos = new Map<string,string>([[chavesPrompt.global,"Global"],[chavesPrompt.router,"Router"],
    [chavesPrompt.triagem,"Triagem"],[chavesPrompt.institucional,"FAQ"],[chavesPrompt.contexto,"Dados"],
    [chavesPrompt.contextoInstitucional,"Dados institucionais"],[chaves.router,"Classificar"],
    [chaves.transferenciaNominal,"Instrucao por nome"],[chaves.transferenciaSetor,"Instrucao por setor"],
    [chaves.resumo,"Instrucao de resumo"]]);
  const repo = {async listarPrompts(){return Array.from(salvos,([chave,valor])=>({chave,valor}));}};
  const modelos = {modeloRouter:"router",modeloTriagem:"triagem",modeloInstitucional:"faq"};
  const dados = {faq:[],equipe:[],roteamentoSetor:{
    async listar(){return [{id:"vendas",nome:"Vendas",ativo:true,recebeDaTriagem:true}];},
    async transferir(){assert.fail("nao foi pedida transferencia");},
  }};
  await agente.responderComBanco(repo,modelos,"Oi",[],dados,async()=>{});
  assert.equal(pedidos[0]?.messages[0]?.content,"Router\n\nClassificar");
  assert.match(pedidos[1]!.messages[0]!.content,/Instrucao por nome\nInstrucao por setor/);
  assert.doesNotMatch(pedidos[1]!.messages[0]!.content,/Instrucao de resumo/);
  salvos.set(chaves.router,"");
  salvos.set(chaves.transferenciaNominal,"");
  salvos.set(chaves.transferenciaSetor,"Outra regra de setor");
  salvos.set("conversa.transferencia.resumo.habilitado","true");
  await agente.responderComBanco(repo,modelos,"Oi",[],dados,async()=>{});
  assert.equal(pedidos[2]?.messages[0]?.content,"Router");
  assert.doesNotMatch(pedidos[3]!.messages[0]!.content,/Instrucao por nome|Instrucao por setor/);
  assert.match(pedidos[3]!.messages[0]!.content,/Outra regra de setor\nInstrucao de resumo/);
});
