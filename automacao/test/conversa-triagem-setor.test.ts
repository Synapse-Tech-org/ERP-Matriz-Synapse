import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { criarTurnoWebhook } from "../src/conversa/agente/turno-webhook.js";
import { ModeloDeAtendimento } from "../src/conversa/agente/modelo.js";
import { chavesPrompt } from "../src/conversa/agente/prompts.js";
import { criarCatalogoEquipe } from "../src/conversa/crm/equipe.js";
import { registrarWebhookConversa, rotaConversa } from "../src/conversa/webhook.js";
import type { MensagemRecebida } from "../src/conversa/entrada.js";
import type { PedidoMensagem } from "../src/followup/contratos.js";
import type { ListaConversa } from "../src/conversa/envio-lista.js";
import { FalhaIntegracao, type TransporteJson } from "../src/followup/http.js";

const vendas = {id:"10000000-0000-4000-8000-000000000001",nome:"Vendas"};
const suporte = {id:"10000000-0000-4000-8000-000000000002",nome:"Suporte"};
const ana = {usuarioId:"20000000-0000-4000-8000-000000000001",nome:"Ana"};
const bia = {usuarioId:"20000000-0000-4000-8000-000000000002",nome:"Bia",setorId:vendas.id};
const entrada:MensagemRecebida = {
  provedor:"meta",instancia:"fixture",telefone:"5511999990001",mensagemId:"inicial",
  mensagemRespondidaId:null,
  conteudo:{tipo:"texto",texto:"Quero falar com um atendente"},
};

test("catalogo usa login tecnico e exclui setores inativos ou fora da triagem", async () => {
  const passos:string[] = [];
  const catalogo = criarCatalogoEquipe({
    AUTOMACAO_CRM_URL:"http://crm",
    AUTOMACAO_CRM_EQUIPE_EMAIL:"conta@example.test",AUTOMACAO_CRM_EQUIPE_SENHA:"fixture",
  },{chamar:async (url,cabecalhos,corpo)=>{
    passos.push(url);
    if (url.endsWith("/login")) {
      assert.deepEqual(corpo,{email:"conta@example.test",senha:"fixture"});
      return {accessToken:"fixture-token",expiraEmSegundos:900};
    }
    assert.equal(cabecalhos.Authorization,"Bearer fixture-token");
    if (url.endsWith("/usuarios")) return [
      {id:ana.usuarioId,nome:ana.nome,ativo:true,papel:"ATENDENTE",statusPresenca:"OFFLINE",email:"nao-enviar@example.test"},
      {id:suporte.id,nome:"Inativo",ativo:false,papel:"ATENDENTE"},
      {id:vendas.id,nome:"Administrador",ativo:true,papel:"ADMINISTRADOR"},
    ];
    return {setores:[{...vendas,ativo:true,recebeDaTriagem:true},
      {...suporte,ativo:false,recebeDaTriagem:true},
      {...suporte,ativo:true,recebeDaTriagem:false}]};
  }});
  assert.ok(catalogo);
  assert.deepEqual(await catalogo.listarSetores(),[vendas]);
  assert.deepEqual(await catalogo.listarDestinosNominais(),[ana]);
  assert.deepEqual(passos,["http://crm/api/v1/auth/login","http://crm/api/v1/setores","http://crm/api/v1/usuarios"]);
  assert.equal(criarCatalogoEquipe({},{chamar:async()=>assert.fail("sem credencial tecnica")}),undefined);
});

function fixture(modo: "numerado" | "menu" | "automatico" | "invalido" | "sem-setor" | "incerteza" = "menu") {
  let pendente:string|null = null;
  let setores = [vendas,suporte], vinculado = false, recusado = false, transferido = false;
  let triagemPorSetor = true;
  const transferencias:unknown[] = [], registros:unknown[] = [], botoes:PedidoMensagem[] = [];
  const listas:ListaConversa[] = [];
  const textos:string[] = [], pedidosModelo:unknown[] = [];
  const http:TransporteJson = {chamar:async(url,_headers,corpo)=>{
    if (url.includes("/mensagens-recebidas/atendimento?")) return {
      atendimentoId:"at1",leadId:"lead-fixture",ativo:true,status:transferido?"EM_ATENDIMENTO":"EM_IA",
    };
    if (url.endsWith("/automation-config")) return {parametros:[
      {chave:"transferencia.por_lista",valor:"false"},
      {chave:"ia.distribuicao.por_setor",valor:String(triagemPorSetor)},
      {chave:"ia.distribuicao.atendente_vinculado",valor:String(vinculado)},
      {chave:"alerta.horario_cliente.inicio",valor:"08:00"},
      {chave:"alerta.horario_cliente.fim",valor:"18:00"},
    ]};
    if (url.endsWith("/atendentes/disponiveis")) return [ana];
    if (url.endsWith("/faq/ativas")) return [];
    if (url.endsWith("/mensagens-sistema")) return vinculado ?
      [{chave:"TRANSFERENCIA_PARA_ATENDENTE",texto:"Transferido para {atendente}."}] : [];
    if (url.endsWith("/envios-automacao/reservas")) return {atendimentoId:"at1",novaReserva:true,...corpo as object};
    if (url.endsWith("/mensagens-enviadas")) { registros.push(corpo); return {}; }
    if (url.endsWith("/transferir-proximo-humano")) {
      transferencias.push(corpo);
      if (recusado) throw new FalhaIntegracao("HTTP_409_SEM_ATENDENTE_ELEGIVEL",409);
      transferido = true;
      const destino = vinculado ? bia : ana;
      return {atendimentoId:"at1",status:"EM_ATENDIMENTO",atendenteId:destino.usuarioId,atendenteNome:destino.nome};
    }
    throw new Error("ROTA_INESPERADA");
  }};
  const modelo = new ModeloDeAtendimento({chamar:async(_url,_headers,corpo)=>{
    if (!(corpo as {tools?: unknown}).tools)
      return {choices:[{finish_reason:"stop",message:{content:"TRIAGEM_OU_TRANSFERENCIA"}}]};
    pedidosModelo.push(corpo);
    const setor = modo==="automatico" || modo==="invalido";
    const nome = modo==="incerteza" ? "pedir_escolha_de_setor" : setor ? "transferir_para_setor" : "transferir_atendimento";
    const argumentos = modo==="incerteza" ? {} : setor ?
      {setorId:modo==="automatico" ? suporte.id : "inventado"} : {atendenteId:null};
    return {choices:[{finish_reason:"tool_calls",message:{tool_calls:[{type:"function",
      function:{name:nome,arguments:JSON.stringify(argumentos)}}]}}]};
  }},"http://modelo","fixture");
  const processar = criarTurnoWebhook({SYNAPSE_TOKEN_INTERNO:"fixture"},{
    ...(modo==="numerado" ? {buffer:{
      adicionar:async()=>{},cancelar:async()=>{pendente=null;},
      menuNumerado:{
        ler:async()=>pendente,
        guardar:async(_at,_m,valor)=>{pendente=valor;},
        consumir:async(_at,_m,valor)=>{
          if (valor!==pendente) return false;
          pendente=null;
          return true;
        },
      },
    }} : {}),
    agente:{modelo,prompts:{listarPrompts:async()=>[
      ...Object.values(chavesPrompt).map(chave=>({chave,valor:"teste"})),
      ...(modo==="menu" ? [{chave:"conversa.transferencia.perguntar_setor",valor:"true"}] : []),
      ...(modo==="numerado" ? [{chave:"conversa.transferencia.perguntar_setor",
        valor:JSON.stringify({modo,abertura:"Escolha",invalida:"Tente novamente"})}] : []),
      {chave:"conversa.ia.regra.setor_automatico",valor:"Instrucao editavel"},
    ]},
      canal:{enviar:async(_telefone,texto)=>{textos.push(texto);return "wamid.texto";}}},
    modelos:{modeloRouter:"router",modeloInstitucional:"institucional",modeloTriagem:"triagem"},
    memoria:{historico:async()=>[{type:"human",content:"O equipamento ja comprado quebrou."}],
      registrarTurno:async()=>{},resetar:async()=>{}},
    http,agora:()=>new Date("2026-12-04T15:00:00Z"),
    catalogoEquipe:{listarSetores:async()=>setores,listarDestinosNominais:async()=>[ana]},
    listas:{enviar:async(_telefone,lista)=>{ listas.push(lista);return "wamid.lista"; }},
    enviarBotoes:async pedido=>{ botoes.push(pedido);return "wamid.menu"; },
  });
  const clique = (id:string):MensagemRecebida => ({...entrada,mensagemId:"clique",
    conteudo:{tipo:"clique",origem:"botao",opcaoId:id,rotulo:"rotulo nao confiavel"}});
  return { processar,clique,botoes,listas,transferencias,registros,textos,pedidosModelo,
    inverter:()=>setores.reverse(),pendente:()=>pendente,
    lote:(texto:string)=>processar(texto,entrada,undefined,{vigente:async()=>true,prepararTexto:async()=>texto}),
    desativarSuporte:()=>{setores=[vendas];},ligarVinculado:()=>{vinculado=true;},recusar:()=>{recusado=true;},
    desligarTriagem:()=>{triagemPorSetor=false;} };
}

test("menu numerado aguarda escolha, preserva ordem e nao chama novamente o modelo",async()=>{
  const f=fixture("numerado");
  assert.equal(await f.lote("1"),"TRIAGEM_SETORES_ENVIADOS");
  assert.deepEqual(f.textos,["Escolha\n\n1. Vendas\n2. Suporte"]);
  f.inverter();
  assert.equal(await f.lote("2x"),"MENU_NUMERADO_ESCOLHA_INVALIDA");
  assert.equal(f.textos[1],"Tente novamente\n\n1. Vendas\n2. Suporte");
  assert.deepEqual(f.transferencias,[]);
  assert.equal(await f.lote(" 2 "),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{setorId:suporte.id}]);
  assert.equal(f.pendente(),null);
  assert.equal(f.pedidosModelo.length,1);
});

test("setor removido exige nova escolha sem rodizio global",async()=>{
  const f=fixture("numerado");
  await f.lote("Oi");
  f.desativarSuporte();
  assert.equal(await f.lote("2"),"TRIAGEM_SETORES_ENVIADOS");
  assert.equal(f.textos[1],"Escolha\n\n1. Vendas");
  assert.deepEqual(f.transferencias,[]);
});

test("por padrao a IA recebe o catalogo e transfere ao setor sem perguntar ao cliente",async()=>{
  const f = fixture("automatico");
  assert.equal(await f.processar("turno",entrada),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{setorId:suporte.id}]);
  assert.deepEqual(f.botoes,[]);
  const corpo = JSON.stringify(f.pedidosModelo[0]);
  assert.match(corpo,/Instrucao editavel/);
  assert.match(corpo,/O equipamento ja comprado quebrou/);
  assert.match(corpo,/LISTA_DE_SETORES/);
  assert.match(corpo,/transferir_para_setor/);
});

test("setor ausente ou inventado nao aciona menu nem transfere pelo rodizio geral",async()=>{
  for (const modo of ["invalido","sem-setor"] as const) {
    const f = fixture(modo);
    assert.equal(await f.processar("turno",entrada),"TRANSFERENCIA_FALHA_COM_AVISO");
    assert.deepEqual(f.transferencias,[]);
    assert.deepEqual(f.botoes,[]);
  }
});

test("a IA pode abrir o menu por incerteza mesmo com o toggle desligado",async()=>{
  const f = fixture("incerteza");
  const decisoes:string[] = [];
  assert.equal(await f.processar("turno",entrada,d=>decisoes.push(d)),"TRIAGEM_SETORES_ENVIADOS");
  assert.ok(decisoes.includes("TRIAGEM_SETOR_MENU_POR_INCERTEZA"));
  assert.match(JSON.stringify(f.pedidosModelo[0]),/pedir_escolha_de_setor/);
  assert.deepEqual(f.transferencias,[]);
  assert.deepEqual(f.botoes[0]?.botoes.map(b=>b.titulo),["Vendas","Suporte"]);
  assert.equal(await f.processar("click",f.clique(f.botoes[0]!.botoes[1]!.id)),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{setorId:suporte.id}]);
});

test("toggle ligado grava BOTOES e o clique envia apenas o setorId assinado",async()=>{
  const f = fixture();
  assert.equal(await f.processar("turno",entrada),"TRIAGEM_SETORES_ENVIADOS");
  assert.deepEqual(f.botoes[0]?.botoes.map(b=>b.titulo),["Vendas","Suporte"]);
  assert.equal((f.registros[0] as {tipo:string}).tipo,"BOTOES");
  assert.deepEqual(f.transferencias,[]);
  assert.doesNotMatch(JSON.stringify(f.pedidosModelo[0]),/Instrucao editavel|transferir_para_setor|pedir_escolha_de_setor/);
  const id = f.botoes[0]!.botoes[1]!.id;
  assert.equal(await f.processar("forjado",f.clique(id+"a")),"TRIAGEM_SETOR_OPCAO_INVALIDA_OU_EXPIRADA");
  assert.deepEqual(f.transferencias,[]);
  assert.equal(await f.processar("click",f.clique(id)),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{setorId:suporte.id}]);
});

test("conta tecnica nao habilita triagem por setor; o toggle vem do CRM",async()=>{
  const f = fixture();
  f.desligarTriagem();
  assert.equal(await f.processar("turno",entrada),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.botoes,[]);
  assert.deepEqual(f.transferencias,[{}]);
});

test("com setores e vinculado ligados, o clique envia o setor e respeita o vinculado retornado pelo CRM",async()=>{
  for (const vinculoAntesDoMenu of [true,false]) {
    const f = fixture();
    if (vinculoAntesDoMenu) f.ligarVinculado();
    assert.equal(await f.processar("turno",entrada),"TRIAGEM_SETORES_ENVIADOS");
    assert.deepEqual(f.botoes[0]?.botoes.map(b=>b.titulo),["Vendas","Suporte"]);
    assert.deepEqual(f.transferencias,[]);
    f.ligarVinculado();
    const m = f.clique(f.botoes[0]!.botoes[1]!.id);
    assert.equal(await f.processar("click",m),"TRANSFERIDO_COM_AVISO_REGISTRADO");
    assert.deepEqual(f.transferencias,[{setorId:suporte.id}]);
    assert.deepEqual(f.textos,["Transferido para Bia."]);
  }
});

test("mudancas de configuracao e falta de atendente nao desviam a conversa para outro setor",async()=>{
  for (const caso of ["setor removido","triagem desligada","sem atendente"]) {
    const f = fixture();
    await f.processar("turno",entrada);
    const m = f.clique(f.botoes[0]!.botoes[1]!.id);
    if (caso==="setor removido") {
      f.desativarSuporte();
      assert.equal(await f.processar("click",m),"TRIAGEM_SETOR_INDISPONIVEL");
    } else if (caso==="triagem desligada") {
      f.desligarTriagem();
      assert.equal(await f.processar("click",m),"TRIAGEM_SETOR_DESLIGADA");
    } else {
      f.recusar();
      const etapas: string[] = [];
      assert.equal(await f.processar("click",m,etapa=>etapas.push(etapa)),"TRANSFERENCIA_FALHA_COM_AVISO");
      assert.ok(etapas.includes("CRM_RECUSOU_TRANSFERENCIA_SEM_ATENDENTE"));
      assert.deepEqual(f.listas[0]?.opcoes.map(a=>a.titulo),["Ana"]);
    }
    assert.deepEqual(f.transferencias,caso==="sem atendente" ? [{setorId:suporte.id}] : []);
  }
});

test("webhook repassa clique por setor mesmo sem referencia a mensagem original",async t=>{
  const app = Fastify();
  t.after(()=>app.close());
  const f = fixture();
  await f.processar("turno",entrada);
  const m = f.clique(f.botoes[0]!.botoes[0]!.id);
  let aceito = 0;
  await registrarWebhookConversa(app,()=>({
    token:"fixture",numeros:new Set([m.telefone]),adaptador:{normalizar:()=>[m]},
    enfileirar:async()=>{aceito++;return true;},registrarDescartes:async()=>{},
  }));
  const r = await app.inject({method:"POST",url:rotaConversa,headers:{
    "x-synapse-evento-id":"30000000-0000-4000-8000-000000000001","x-synapse-webhook-token":"fixture",
  },payload:{}});
  assert.equal(r.statusCode,202);
  assert.equal(aceito,1);
});
