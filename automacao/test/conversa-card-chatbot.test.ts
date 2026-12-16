import assert from "node:assert/strict";
import test from "node:test";
import { criarTurnoWebhook } from "../src/conversa/agente/turno-webhook.js";
import { ModeloDeAtendimento } from "../src/conversa/agente/modelo.js";
import { chavesPrompt } from "../src/conversa/agente/prompts.js";
import { cpfDoCard, separarInformacoes } from "../src/conversa/agente/informacoes-chatbot.js";
import type { MensagemRecebida } from "../src/conversa/entrada.js";
import type { DecisaoConversa } from "../src/conversa/decisoes.js";
import { DiagnosticoTurno } from "../src/conversa/diagnostico-turno.js";
import { CardChatbotCrm, causaInformacoesChatbot } from "../src/conversa/crm/informacoes-chatbot.js";
import { CpfDoLeadCrm } from "../src/conversa/crm/cpf-do-lead.js";
import { FalhaIntegracao, HttpJson, type TransporteJson } from "../src/followup/http.js";
import { chaveResumoTransferencia } from "../src/conversa/agente/configuracao-resumo-transferencia.js";

const cpf = "123.456.789-09";
const resumo = "Solicita\u00e7\u00e3o: Suporte para freezer\nCPF informado: 12345678909";
const atendente = "12345678-1111-4444-8888-444444444444";
const argumentos = JSON.stringify({atendenteId:null,informacoes:{solicitacao:"Suporte para freezer",cpfInformado:cpf}});

test("informacoes so aproveitam CPF de uma fala real do cliente e nao misturam com o destino", () => {
  assert.deepEqual(separarInformacoes(argumentos,true,["Meu CPF e "+cpf+"."]),
    {argumentos:'{"atendenteId":null}',conteudo:resumo});
  assert.deepEqual(separarInformacoes(argumentos,true,["Meu telefone e 5512345678909"]),
    {argumentos:'{"atendenteId":null}',conteudo:"Solicita\u00e7\u00e3o: Suporte para freezer"});
  assert.deepEqual(separarInformacoes(argumentos,false,[cpf]),{argumentos});
  assert.equal(cpfDoCard(resumo),"12345678909");
  assert.equal(cpfDoCard(resumo.replace("12345678909","12345678908")),undefined);
  assert.equal(cpfDoCard("CPF informado: 00000000000"),undefined);
  assert.equal(cpfDoCard("Solicitacao: CPF informado: 12345678909"),undefined);
});

test("CPF da ficha usa contrato preenchimento e preserva um CPF ja existente ou gravado em paralelo", async () => {
  for (const estado of ["vazio","existente","concorrente"] as const) {
    const chamadas: unknown[] = [];
    const rota = "http://crm.invalid/internal/v1/ev05/leads/lead/preenchimento";
    const crm = new CpfDoLeadCrm("http://crm.invalid","fixture",{async chamar(url,headers,corpo) {
      assert.equal(url,rota);
      chamadas.push({headers,corpo});
      return corpo ? {leadId:"lead",cpf:estado==="concorrente" ? "IGNORADO_JA_PREENCHIDO" : "APLICADO"}
        : {leadId:"lead",cpf:{preenchido:estado==="existente"}};
    }});
    assert.equal(await crm.registrar("lead","T","12345678909"),
      estado==="vazio" ? "CPF_LEAD_GRAVADO" : "CPF_LEAD_JA_PREENCHIDO");
    assert.deepEqual(chamadas,[{headers:{"X-Synapse-Token":"fixture"},corpo:undefined},
      ...(estado==="existente" ? [] : [{headers:{"X-Synapse-Token":"fixture","Idempotency-Key":"T:cpf-lead"},
        corpo:{leadId:"lead",cpf:"12345678909"}}])]);
  }
});

test("card repete 503 e erro de rede com o mesmo atendimento, chave e corpo", async () => {
  for (const falha of [503,0]) {
    const requests: unknown[] = [];
    const http = new HttpJson(500,async (url,init) => {
      requests.push({url,headers:init?.headers,body:JSON.parse(String(init?.body))});
      if (requests.length === 1) {
        if (falha === 0) throw new TypeError("erro de rede");
        return Response.json({}, {status:falha});
      }
      return Response.json({id:"card",atendimentoId:"at",registradoEm:"2026-12-13T10:00:00Z"});
    },causaInformacoesChatbot);
    const crm = new CardChatbotCrm("http://crm.invalid","fixture",http,async () => {});
    assert.deepEqual(await crm.registrar("at","T",resumo),{resultado:"CARD_CHATBOT_REGISTRADO",http:200,tentativas:2});
    assert.deepEqual(requests,[0,1].map(() => ({
      url:"http://crm.invalid/internal/v1/atendimentos/at/informacoes-do-chatbot",
      headers:{"X-Synapse-Token":"fixture","Idempotency-Key":"T:informacoes","Content-Type":"application/json"},
      body:{conteudo:resumo},
    })));
  }
});

test("conflitos e 4xx nao repetem o card, nem devolvem conteudo em diagnostico", async () => {
  for (const [status,motivo] of [
    [409,"FUNCIONALIDADE_DESABILITADA"], [409,"ATENDIMENTO_FINALIZADO"], [409,"ATENDIMENTO_NAO_TRANSFERIDO"],
    [409,null], [400,null], [401,null], [404,null], [422,null], [429,null],
  ] as const) {
    const http = new HttpJson(500,async () => Response.json({motivo,detail:resumo},{status}),causaInformacoesChatbot);
    const crm = new CardChatbotCrm("http://crm.invalid","fixture",http,async () => assert.fail("nao pode repetir"));
    assert.deepEqual(await crm.registrar("at","T",resumo),{
      resultado:motivo === "FUNCIONALIDADE_DESABILITADA" ? "CARD_CHATBOT_DESABILITADO" : "CARD_CHATBOT_FALHA",
      http:status,tentativas:1,
    });
  }
});

const modelos = {modeloRouter:"router",modeloTriagem:"triagem",modeloInstitucional:"faq"};
function cenario(modo: "direto"|"fila200"|"fila202"|"recusado"|"lista", erroCard = false, resumoAtivo: string | null = "true",
  erroCpf = false) {
  const chamadas:string[] = [];
  const decisoes:DecisaoConversa[] = [];
  const cards: {at:string; chave:string; conteudo:string}[] = [];
  const fichas: {lead:string; chave:string; cpf:string}[] = [];
  const diagnostico = new DiagnosticoTurno();
  let escolha = "";
  let pendencia: {opcao:string;conteudo:string} | undefined;
  const modelo = new ModeloDeAtendimento({async chamar(_url,_h,body) {
    const pedido = body as {model:string;tools?:{function:{parameters:{required:string[]}}}[]};
    if (pedido.model === "router") return {choices:[{finish_reason:"stop",message:{content:"TRIAGEM_OU_TRANSFERENCIA"}}]};
    assert.equal(pedido.tools?.[0]?.function.parameters.required.includes("informacoes"),resumoAtivo==="true");
    return {choices:[{finish_reason:"tool_calls",message:{tool_calls:[{type:"function",
      function:{name:"transferir_atendimento",arguments:resumoAtivo==="true" ? argumentos : '{"atendenteId":null}'}}]}}]};
  }},"https://modelo.invalid","fixture",true,true);
  const http:TransporteJson = {async chamar(rota,headers,corpo,observar) {
    if (rota.includes("/mensagens-recebidas/atendimento?")) return {atendimentoId:"at",leadId:"lead-fixture",status:"EM_IA",ativo:true};
    if (rota.endsWith("/automation-config")) return {parametros:[
      {chave:"transferencia.por_lista",valor:String(modo==="lista")},
      {chave:"ia.distribuicao.fila_aguardando_humano",valor:String(modo.startsWith("fila"))}]};
    if (rota.endsWith("/atendentes/disponiveis")) return [{usuarioId:atendente,nome:"Teste"}];
    if (rota.endsWith("/faq/ativas") || rota.endsWith("/mensagens-sistema")) return [];
    if (rota.endsWith("/envios-automacao/reservas")) return {atendimentoId:"at",novaReserva:true,...corpo as object};
    if (rota.endsWith("/mensagens-enviadas")) return {};
    if (rota.endsWith("/transferir") || rota.endsWith("/transferir-proximo-humano")) {
      chamadas.push(headers["Idempotency-Key"]!);
      if (modo==="recusado" || modo.startsWith("fila")) throw new FalhaIntegracao("HTTP_409_SEM_ATENDENTE_ONLINE",409);
      return {atendimentoId:"at",atendenteId:atendente,atendenteNome:"Teste",status:"EM_ATENDIMENTO"};
    }
    if (rota.endsWith("/aguardar-atendente")) {
      chamadas.push(headers["Idempotency-Key"]!);
      observar?.({http:modo==="fila200" ? 200 : 202,tentativas:1,partesJson:1,duracaoMs:0});
      return modo==="fila200"
        ? {atendimentoId:"at",atendenteId:atendente,status:"EM_ATENDIMENTO",resultado:"TRANSFERIDO",dentroDoExpediente:true}
        : {atendimentoId:"at",resultado:"AGUARDANDO",dentroDoExpediente:true,primeiraVez:false,aguardandoDesde:"2026-12-13T10:00:00Z"};
    }
    assert.fail("rota inesperada: "+rota);
  }};
  const turno = criarTurnoWebhook({SYNAPSE_TOKEN_INTERNO:"fixture"},{
    handoffCrm:true,http,modelos,
    agente:{modelo,canal:{async enviar(){return "wa";}},
      prompts:{async listarPrompts(){return [...Object.values(chavesPrompt).map(chave=>({chave,valor:"fixture"})),
        ...(resumoAtivo === null ? [] : [{chave:chaveResumoTransferencia,valor:resumoAtivo}])];}}},
    listas:{async enviar(_telefone,lista){escolha=lista.opcoes[0]!.id; return "lista";}},
    memoria:{async historico(){return [];},async registrarTurno(){},async resetar(){}},
    cardChatbot:{
      async habilitado(){return resumoAtivo==="true";},
      crm:{async registrar(at,chave,conteudo){
        chamadas.push("card");
        cards.push({at,chave,conteudo});
        return erroCard ? {resultado:"CARD_CHATBOT_FALHA",http:503,tentativas:2}
          : {resultado:"CARD_CHATBOT_REGISTRADO",http:200,tentativas:1};
      }},
      ficha:{async registrar(lead,chave,cpf) {
        chamadas.push("cpf");
        fichas.push({lead,chave,cpf});
        if (erroCpf) throw new Error("CRM_INDISPONIVEL");
        return "CPF_LEAD_GRAVADO";
      }},
      pendentes:{
        async guardar(_at,opcoes,conteudo){pendencia={opcao:opcoes[0]!.id,conteudo};},
        async retirar(_at,opcao){if (pendencia?.opcao === opcao) { const texto=pendencia.conteudo; pendencia=undefined; return texto; }},
        async limpar(){pendencia=undefined;},
      },
    },
  });
  const entrada:MensagemRecebida = {provedor:"z-api",instancia:"z",telefone:"5511999990001",
    mensagemId:"m",mensagemRespondidaId:null,conteudo:{tipo:"texto",texto:"Meu freezer nao liga. CPF "+cpf}};
  const registrar = (d:DecisaoConversa) => {decisoes.push(d);};
  return {chamadas,cards,fichas,decisoes,diagnostico,desligarResumo:() => {resumoAtivo="false";},
    rodar:() => turno("execucao",entrada,registrar,undefined,diagnostico),
    clicar:() => turno("clique",{...entrada,mensagemId:"c",conteudo:{tipo:"clique",origem:"lista",opcaoId:escolha,rotulo:"Teste"}},registrar)};
}

test("rodizio confirmado e fila 200 gravam o card e o CPF; 202 e recusa nao gravam", async () => {
  for (const modo of ["direto","fila200","fila202","recusado"] as const) {
    const t = cenario(modo);
    const resultado = await t.rodar();
    if (modo === "direto" || modo === "fila200") {
      assert.equal(resultado,"TRANSFERIDO_NO_CRM");
      assert.deepEqual(t.cards,[{at:"at",chave:"conversa:execucao:"+(modo==="direto"?"transferencia":"fila"),conteudo:resumo}]);
      assert.deepEqual(t.fichas,[{lead:"lead-fixture",chave:t.cards[0]?.chave,cpf:"12345678909"}]);
      assert.ok(t.decisoes.indexOf("TRANSFERENCIA_CONFIRMADA_NO_CRM") < t.decisoes.indexOf("CPF_LEAD_GRAVADO"));
      assert.ok(t.decisoes.indexOf("TRANSFERENCIA_CONFIRMADA_NO_CRM") < t.decisoes.indexOf("CARD_CHATBOT_REGISTRADO"));
      assert.equal(t.chamadas.at(-1),"card");
      assert.doesNotMatch(JSON.stringify(t.diagnostico.eventos()),/12345678909|Suporte para freezer/);
    } else assert.deepEqual([t.cards,t.fichas],[[],[]]);
  }
});

test("lista nao grava card ate o cliente escolher e o CRM confirmar o atendimento", async () => {
  const t = cenario("lista");
  assert.equal(await t.rodar(),"LISTA_ATENDENTES_ENVIADA");
  assert.deepEqual([t.cards,t.fichas],[[],[]]);
  assert.equal(await t.clicar(),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(t.cards,[{at:"at",chave:"conversa:clique:transferencia",conteudo:resumo}]);
  assert.deepEqual(t.fichas,[{lead:"lead-fixture",chave:"conversa:clique:transferencia",cpf:"12345678909"}]);
});

test("falha definitiva no card nao modifica o resultado da transferencia", async () => {
  const t = cenario("direto",true);
  assert.equal(await t.rodar(),"TRANSFERIDO_NO_CRM");
  assert.ok(t.decisoes.includes("CARD_CHATBOT_FALHA"));
  assert.ok(t.decisoes.includes("CPF_LEAD_GRAVADO"));
});

test("falha ao gravar CPF nao impede o card nem a transferencia", async () => {
  const t = cenario("direto",false,"true",true);
  assert.equal(await t.rodar(),"TRANSFERIDO_NO_CRM");
  assert.ok(t.decisoes.includes("CPF_LEAD_GRAVACAO_FALHOU"));
  assert.ok(t.decisoes.includes("CARD_CHATBOT_REGISTRADO"));
});

test("resumo desligado ou ausente transfere sem pedir argumentos de resumo nem fazer o POST", async () => {
  for (const estado of ["false",null,"invalido"]) {
    const t = cenario("direto",false,estado);
    assert.equal(await t.rodar(),"TRANSFERIDO_NO_CRM");
    assert.deepEqual(t.chamadas,["conversa:execucao:transferencia"]);
    assert.deepEqual(t.cards,[]);
  }
});

test("desligar o card antes do clique nao descarta o CPF que ja foi coletado", async () => {
  const t = cenario("lista");
  assert.equal(await t.rodar(),"LISTA_ATENDENTES_ENVIADA");
  t.desligarResumo();
  assert.equal(await t.clicar(),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(t.chamadas,["conversa:clique:transferencia","cpf"]);
  assert.deepEqual(t.cards,[]);
});
