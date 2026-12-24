import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { FluxoAvaliacao, finalizacaoAvaliavel } from "../src/conversa/agente/fluxo-avaliacao.js";
import type { AvaliacaoPendente } from "../src/conversa/agente/avaliacao.js";
import type { MensagemRecebida } from "../src/conversa/entrada.js";
import { registrarWebhookConversa } from "../src/conversa/webhook.js";
import { EntradaEvolution } from "../src/conversa/evolution.js";
import { criarTurnoWebhook } from "../src/conversa/agente/turno-webhook.js";
import type { TransporteJson } from "../src/followup/http.js";

const uuid = (n:number) => "11111111-1111-4111-8111-" + String(n).padStart(12,"0");
const payload = { evento_id:uuid(1), atendimento_id:uuid(2), lead_id:uuid(3), atendente_id:uuid(4),
  wa_id:"5511999990001",status_finalizacao:"FINALIZADO",operacao:"FINALIZAR_INDIVIDUAL",finalizacao_em_massa:false };
const evento = finalizacaoAvaliavel(payload)!;
const mensagem: MensagemRecebida = { telefone:evento.telefone,provedor:"evolution",instancia:"hml",
  mensagemId:"resposta",mensagemRespondidaId:"convite",conteudo:{tipo:"texto",texto:"7"} };

function simular(habilitada = true, publico: ReadonlySet<string> | null = new Set([evento.telefone])) {
  let pendente:AvaliacaoPendente|null = null, reservada = false;
  let agora = new Date("2026-12-03T12:00:00Z");
  const chamadas: {url:string; corpo:unknown}[] = [], saidas: string[] = [], etapas:string[] = [];
  const fluxo = new FluxoAvaliacao({
    base:"http://backend",token:"fixture",publico,agora:() => agora,
    pendencias:{
      reservar:async () => !reservada && (reservada = true),
      abrir:async p => {pendente=p;}, vigente:async () => pendente,
      reivindicar:async () => Boolean(pendente),
      resolver:async (_id,concluida) => {if(concluida) pendente=null;},
    },
    canal:{
      provedor:"evolution",instancia:"hml",texto:{enviar:async (_tel,texto) => {saidas.push(texto);return "aviso";}},
      botoes:{validar:() => {},enviar:async pedido => {saidas.push(pedido.texto);return "convite";}},
    },
    http:{chamar:async (url,_headers,corpo) => {
      chamadas.push({url,corpo});
      if (url.endsWith("automation-config")) return {parametros:[{chave:"avaliacao_atendimento.habilitada",valor:String(habilitada)}]};
      if (url.endsWith("mensagens-sistema")) return [
        {chave:"PEDIDO_DE_AVALIACAO",texto:"Como foi?"},
        {chave:"AGRADECIMENTO_PELA_AVALIACAO",texto:"Obrigado pela nota {nota}."},
      ];
      if (url.endsWith("envios-proativos/reservas")) return {podeEnviar:true};
      return {};
    }},
  });
  return {fluxo, chamadas, saidas, etapas, registrar:(e:string)=>etapas.push(e),
    pendente:() => pendente, avancar:(min:number) => {agora = new Date(agora.getTime()+min*60_000);},
    suprimir:() => {reservada=true;}};
}

test("EV-08 grava nota no atendimento original e nao repete agradecimento no segundo clique", async () => {
  const s = simular();
  assert.equal(await s.fluxo.convidar(evento,s.registrar),"AVALIACAO_CONVITE_ENVIADO");
  assert.equal(await s.fluxo.convidar(evento,s.registrar),"AVALIACAO_JA_TRATADA_OU_SUPRIMIDA");
  const opcaoId = s.pendente()!.opcoes[1]!.id;
  const clique:MensagemRecebida = {...mensagem,conteudo:{tipo:"clique",origem:"botao",opcaoId,rotulo:"10"}};
  assert.equal(await s.fluxo.responder(uuid(5),clique,s.registrar),"AVALIACAO_NOTA_REGISTRADA");
  assert.equal(await s.fluxo.responder(uuid(6),clique,s.registrar),"AVALIACAO_SEM_PENDENCIA_OU_OPCAO_INVALIDA");
  assert.deepEqual(s.chamadas.filter(c=>c.url.endsWith("/avaliacao")),
    [{url:"http://backend/internal/v1/atendimentos/" + evento.atendimentoId + "/avaliacao",corpo:{nota:7,comentario:"Bom"}}]);
  assert.deepEqual(s.saidas,["Como foi?","Obrigado pela nota 7."]);
  assert.ok(s.etapas.includes("AVALIACAO_PENDENCIA_ENCERRADA"));
});

test("EV-08 respeita piloto fechado e nao exige lista em producao", async () => {
  const piloto = simular(true,new Set());
  assert.equal(await piloto.fluxo.convidar(evento,piloto.registrar),"AVALIACAO_FORA_DO_PUBLICO");
  assert.equal(piloto.chamadas.length,0);
  const producao = simular(true,null);
  assert.equal(await producao.fluxo.convidar(evento,producao.registrar),"AVALIACAO_CONVITE_ENVIADO");
});

test("EV-08 encerra sem nota por texto e nao consome texto se passaram 180 minutos", async () => {
  const vigente = simular(), expirado = simular();
  for (const s of [vigente,expirado]) await s.fluxo.convidar(evento,s.registrar);
  expirado.avancar(180);
  assert.equal(await expirado.fluxo.responder(uuid(5),mensagem),null);
  assert.equal(await vigente.fluxo.responder(uuid(5),mensagem),"AVALIACAO_ENCERRADA_SEM_NOTA");
  assert.equal(vigente.pendente(),null);
  assert.ok(!vigente.chamadas.some(c=>c.url.endsWith("/avaliacao")));
});

test("EV-08 respeita toggle, publico e supressao do sair", async () => {
  const desligado = simular(false), troca = simular();
  troca.suprimir();
  assert.equal(await desligado.fluxo.convidar(evento,desligado.registrar),"AVALIACAO_DESABILITADA");
  assert.equal(await troca.fluxo.convidar(evento,troca.registrar),"AVALIACAO_JA_TRATADA_OU_SUPRIMIDA");
  assert.equal(await troca.fluxo.convidar({...evento,telefone:"5511999990002"},troca.registrar),"AVALIACAO_FORA_DO_PUBLICO");
  assert.equal(troca.saidas.length + desligado.saidas.length,0);
  assert.ok(!troca.chamadas.some(c=>c.url.endsWith("/reservas")));
});

test("webhook de finalizacao autentica e descarta lote, atendimento aberto e falta de responsavel", async t => {
  const app = Fastify();
  t.after(() => app.close());
  const enfileirados: unknown[] = [];
  registrarWebhookConversa(app,()=>({token:"outro",numeros:new Set(),adaptador:new EntradaEvolution("hml"),
    enfileirar:async () => false,registrarDescartes:async () => {},
    avaliacao:{token:"fixture",header:"x-avaliacao",enfileirar:async e => {enfileirados.push(e);}},
  }));
  const enviar = async (body:Record<string,unknown>,token="fixture") => (await app.inject({
    method:"POST",url:"/internal/v1/conversa/avaliacao/finalizacao",headers:{"x-avaliacao":token},payload:body,
  })).statusCode;
  assert.equal(await enviar(payload,"outro"),401);
  assert.equal(await enviar({...payload,finalizacao_em_massa:true}),204);
  assert.equal(await enviar({...payload,atendente_id:null}),204);
  assert.equal(await enviar({...payload,status_finalizacao:"EM_IA"}),204);
  assert.equal(await enviar(payload),202);
  assert.deepEqual(enfileirados,[evento]);
});

test("Evolution le quick_reply referenciado sem inferir a opcao pelo titulo", () => {
  const entrada = new EntradaEvolution("hml");
  const reply = {name:"quick_reply",paramsJson:JSON.stringify({id:"ev08_avaliacao_bom:fixture",display_text:"Bom"})};
  const pacote = (nativeFlowResponseMessage:object) => ({
    event:"messages.upsert",instance:"hml",
    data:{key:{id:"resp",fromMe:false,remoteJid:evento.telefone+"@s.whatsapp.net"},messageTimestamp:1,
      message:{interactiveResponseMessage:{nativeFlowResponseMessage,contextInfo:{stanzaId:"convite"}}}},
  });
  const m = entrada.normalizar(pacote(reply))[0];
  assert.equal(m?.mensagemRespondidaId,"convite");
  assert.deepEqual(m?.conteudo,{tipo:"clique",origem:"botao",opcaoId:"ev08_avaliacao_bom:fixture",rotulo:"Bom"});
  assert.deepEqual(entrada.normalizar(pacote({...reply,paramsJson:'{"display_text":"Bom"}'})),[]);
});

test("avaliacao e recusa de follow-up sao tratadas antes da guarda de atendimento humano", async () => {
  const chamadas:string[] = [];
  const http:TransporteJson = {chamar:async url => {
    if (url.endsWith("automation-config")) return {parametros:[]};
    if (url.includes("mensagens-recebidas/atendimento"))
      return {ativo:true,status:"EM_ATENDIMENTO",atendimentoId:evento.atendimentoId,leadId:evento.leadId};
    if (url.endsWith("/finalizar")) {
      chamadas.push("finalizar");
      return {status:"FINALIZADO",atendimentoId:evento.atendimentoId,leadId:evento.leadId};
    }
    throw new Error("CRM nao esperado");
  }};
  const turno = criarTurnoWebhook({SYNAPSE_TOKEN_INTERNO:"fixture"},{
    http, agente:{prompts:{listarPrompts:async()=>[]},modelo:{responderComBanco:async()=>assert.fail("nao chama IA")},
      canal:{enviar:async()=>assert.fail("nao envia resposta IA")}},
    memoria:{historico:async()=>[],registrarTurno:async()=>{},resetar:async()=>{}},
    modelos:{modeloRouter:"router",modeloInstitucional:"institucional",modeloTriagem:"triagem"},
    avaliacao:{responder:async (_id,m) => m.conteudo.tipo==="texto" ? "AVALIACAO_ENCERRADA_SEM_NOTA" :
      m.conteudo.tipo==="clique" && m.conteudo.opcaoId==="aval" ? "AVALIACAO_NOTA_REGISTRADA" : null},
    respostasFollowup:{identificar:async m => ({escolha:"nao",
      atendimentoId:m.conteudo.tipo==="clique" && m.conteudo.opcaoId==="antigo" ? uuid(7) : evento.atendimentoId}),
      recusar:async()=>{chamadas.push("recusar");}},
    suprimirAvaliacao:async()=>{chamadas.push("suprimir");},
  });
  const clicar = (opcaoId:string) => turno(uuid(5),{...mensagem,conteudo:{tipo:"clique",origem:"botao",opcaoId,rotulo:"Nao"}});
  assert.equal(await clicar("aval"),"AVALIACAO_NOTA_REGISTRADA");
  assert.equal(await turno(uuid(6),mensagem),"AVALIACAO_ENCERRADA_SEM_NOTA");
  assert.deepEqual(chamadas,[]);
  assert.equal(await clicar("recusa"),"FOLLOWUP_RECUSA_REGISTRADA");
  assert.deepEqual(chamadas,["recusar","suprimir","finalizar"]);
  assert.equal(await clicar("antigo"),"FOLLOWUP_RECUSA_REGISTRADA");
  assert.deepEqual(chamadas,["recusar","suprimir","finalizar","recusar"]);
});
