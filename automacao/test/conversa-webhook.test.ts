import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { EntradaEvolution } from "../src/conversa/evolution.js";
import { EntradaMeta } from "../src/conversa/meta.js";
import { EntradaZApi } from "../src/conversa/z-api.js";
import { criarIndicadorDigitando } from "../src/conversa/indicador-digitando.js";
import type { MensagemRecebida } from "../src/conversa/entrada.js";
import type { ListaConversa } from "../src/conversa/envio-lista.js";
import type { Descartes } from "../src/conversa/descartes.js";
import { prepararListaSaida } from "../src/conversa/agente/lista-saida.js";
import { opcoesTransferencia, prefixoOpcaoAjuda } from "../src/conversa/agente/opcoes-transferencia.js";
import { decidirExpediente, lerExpedienteFaq, retornoExpediente } from "../src/conversa/agente/expediente-transferencia.js";
import { registrarWebhookConversa, rotaConversa } from "../src/conversa/webhook.js";
import { criarTurnoWebhook, idEntradaCrm } from "../src/conversa/agente/turno-webhook.js";
import { ModeloDeAtendimento } from "../src/conversa/agente/modelo.js";
import { agruparMensagens } from "../src/conversa/agrupar-mensagens.js";
import { chavesPrompt } from "../src/conversa/agente/prompts.js";
import { chaveEscopoMemoria, type EscopoMemoria } from "../src/conversa/agente/configuracao-memoria.js";
import { FalhaIntegracao, type TransporteJson } from "../src/followup/http.js";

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

function simular(opcao = "", buffer?:Parameters<typeof criarTurnoWebhook>[1]["buffer"],
  expediente?:{falharLembrete?:boolean; nominal?:"unico"|"ambiguo"|"id_inventado"; distribuiFora?:boolean;
    recusado?:boolean|"setor"; semEquipe?:boolean; catalogoSetores?:"ausente"|"falha";
    escolhaSetor?:"valida"|"inventada"; configFora?:string; vinculado?:boolean},
  indicarDigitando?: Parameters<typeof criarTurnoWebhook>[1]["indicarDigitando"],
  vinculo?: {falhas:number; status?:number; aguardar:(ms:number)=>Promise<void>},
  processarMidia?: Parameters<typeof criarTurnoWebhook>[1]["processarMidia"],
  escopoMemoria?:EscopoMemoria) {
  const passos: string[] = [];
  const registros: unknown[] = [];
  const digitandoNosEnvios: boolean[] = [];
  const semEquipe = opcao.startsWith("transferir sem equipe") || opcao==="categoria invalida sem equipe" ||
    Boolean(expediente && (!expediente.distribuiFora || expediente.semEquipe));
  const rodizio = opcao.startsWith("transferir rodizio") || opcao.startsWith("categoria invalida") || expediente?.distribuiFora;
  const aviso = opcao === "transferir com aviso" || opcao === "transferir rodizio com aviso";
  const respostaVazia = opcao.startsWith("resposta vazia");
  const textoRecuperacao = opcao === "resposta vazia com aviso longo"
    ? "a".repeat(1022) + "\u{1F44B} restante" : "Pode repetir ou escolher um atendente?";
  let leituras = 0;
  let transferido = false;
  let chaveTransferencia: unknown;
  let consultasSetores = 0;
  const listas: ListaConversa[] = [];
  const atendente = "11111111-1111-4111-8111-111111111111";
  const setorVendas = "22222222-2222-4222-8222-222222222222";
  const http: TransporteJson = { chamar: async (url, cabecalhos, corpo) => {
    assert.equal(cabecalhos["X-Synapse-Token"], "interno");
    if (url.includes("mensagens-recebidas/atendimento")) {
      leituras++;
      assert.ok([idEntradaCrm(mensagem!),idEntradaCrm({...mensagem!,mensagemId:"clique1"}),
        idEntradaCrm({...mensagem!,mensagemId:"audio1"})]
        .includes(new URL(url).searchParams.get("idExterno") ?? ""));
      if (vinculo && leituras<=vinculo.falhas)
        throw new FalhaIntegracao("HTTP_"+(vinculo.status ?? 404),vinculo.status ?? 404);
      const assumido = (opcao==="assumido" || opcao==="categoria invalida assumido") && leituras>1;
      if (opcao==="finalizado") return {ativo:false,status:"FINALIZADO",atendimentoId:"at1",leadId:"lead-fixture"};
      return { ativo:true, status:transferido || assumido ? "EM_ATENDIMENTO" : "EM_IA", atendimentoId:"at1", leadId:"lead-fixture" };
    }
    if (url.endsWith("/faq/ativas")) return expediente
      ? [{pergunta:"Qual o horario de atendimento?",resposta:"Segunda a sexta das 8h as 23h"}] : [];
    if (url.endsWith("/mensagens-sistema")) return expediente ? [
      {chave:"FORA_DO_EXPEDIENTE",texto:"Fora do expediente: {horario}."},
      {chave:"TRANSFERENCIA_PARA_ATENDENTE",texto:"Transferido para {atendente}."},
    ] : aviso
      ? [{chave:"TRANSFERENCIA_PARA_ATENDENTE",texto:"Transferido para [atendente]."}]
      : respostaVazia ? [{chave:"TRANSFERENCIA_INDISPONIVEL",texto:textoRecuperacao,ativo:true}]
      : opcao === "transferir sem equipe com aviso"
        ? [{chave:"SEM_ATENDENTES_DISPONIVEIS",texto:"Equipe indisponivel."}] : [];
    if (url.endsWith("/atendentes/disponiveis")) return semEquipe ? [] : [{usuarioId:atendente,nome:"Ana"}];
    if (url.endsWith("/automation-config")) return {parametros:[
      {chave:"transferencia.por_lista",valor:String(!rodizio)},
      ...(expediente?.vinculado ? [{chave:"ia.distribuicao.atendente_vinculado",valor:"true"}] : []),
      ...(expediente?.distribuiFora || expediente?.configFora ? [{chave:"ia.distribuicao.fora_expediente",
        valor:expediente.configFora ?? '{"ativa":true}'}] : []),
      ...(expediente ? [{chave:"alerta.horario_cliente.inicio",valor:"08:00"},
        {chave:"alerta.horario_cliente.fim",valor:"18:00"},
        {chave:"alerta.horario_cliente.sex",valor:"fechado"},
        {chave:"alerta.horario_cliente.sab",valor:"09:30-12:00"}] : []),
    ]};
    if (url.endsWith("/at1/lembretes")) {
      passos.push("lembrete");
      assert.deepEqual(corpo,{texto:"Retomar atendimento",dataHora:"2026-11-28T12:35:00.000Z"});
      assert.equal(cabecalhos["Idempotency-Key"],String(chaveTransferencia).replace(/:transferencia$/,":lembrete"));
      if (expediente?.falharLembrete) throw new Error("CRM_INDISPONIVEL");
      return {};
    }
    if (url.includes("/at1/transferir")) {
      assert.equal(cabecalhos["Idempotency-Key"],opcao==="transferir lista sem escolha" ||
        url.endsWith("/at1/transferir") && (expediente?.distribuiFora || opcao.startsWith("categoria invalida"))
        ? "conversa:clique:transferencia" : "conversa:job:transferencia");
      assert.deepEqual(corpo,url.endsWith("/transferir-proximo-humano")
        ? expediente?.distribuiFora ? {setorId:setorVendas} : {}
        : {atendenteId:atendente});
      passos.push("transferencia");
      if (expediente?.recusado && url.endsWith("/transferir-proximo-humano"))
        throw expediente.recusado === "setor" ? new FalhaIntegracao("HTTP_422",422)
          : new FalhaIntegracao("HTTP_409_SEM_ATENDENTE_ONLINE",409);
      if (opcao==="transferir sem confirmacao") return {};
      chaveTransferencia = cabecalhos["Idempotency-Key"];
      transferido = true;
      return {atendimentoId:"at1",atendenteId:atendente,status:"EM_ATENDIMENTO",
        ...(rodizio && aviso ? {atendenteNome:"Ana Souza"} : {})};
    }
    if (url.endsWith("/at1/envios-automacao/reservas")) {
      passos.push("reserva");
      return { atendimentoId:"at1", ...corpo as object, novaReserva:opcao!=="reservado" };
    }
    if (url.endsWith("/at1/mensagens-enviadas")) {
      passos.push("registro");
      registros.push(corpo);
      if (buffer || expediente) return {};
      if (opcao==="categoria invalida sem equipe") {
        assert.equal((corpo as {tipo:string}).tipo,"TEXTO");
        return {};
      }
      if (opcao==="transferir lista sem escolha" || opcao==="transferir sem confirmacao" || opcao.startsWith("categoria invalida") || respostaVazia) {
        const dados = corpo as Record<string,unknown>;
        assert.equal(dados.tipo,"LISTA");
        assert.equal(dados.opcoes,JSON.stringify(listas[0]?.opcoes));
        return {};
      }
      assert.deepEqual(corpo,{wamid:"aceite",tipo:"TEXTO",
        conteudo:aviso ? (rodizio ? "Transferido para Ana Souza." : "Transferido para Ana.") :
          semEquipe ? "Equipe indisponivel." : "resposta fixture",chaveDeEnvio:"conversa:job",
        origemTipo:"RESPOSTA_IA",origemExecucaoId:"ia_job"});
      if (opcao==="registro indisponivel") throw new Error();
      return {};
    }
    throw new Error("ROTA_INESPERADA");
  }};
  const modelo = new ModeloDeAtendimento({chamar:async (url,_headers,corpo) => {
    if (respostaVazia && url.endsWith("/responses")) {
      passos.push("modelo");
      return {status:"completed",output:[{type:"message",role:"assistant",phase:"final_answer",
        status:"completed",content:[{type:"output_text",text:" "}]}]};
    }
    const triagem = opcao.startsWith("transferir") || opcao === "triagem conversa" || respostaVazia;
    const resposta = passos.includes("modelo");
    const pedido = corpo as Record<string,unknown>;
    assert.equal(pedido.model, resposta ? "gpt-6-luna" : "router");
    assert.equal("tools" in pedido, triagem && resposta);
    assert.equal(pedido.reasoning_effort, triagem && resposta ? "none" : undefined);
    if (resposta) {
      const instrucoes = (pedido.messages as {content:string}[])[0]?.content ?? "";
      assert.doesNotMatch(instrucoes,/Na primeira resposta de texto, comece com esta saudacao/);
      const contextoCrm = (pedido.messages as {content:string}[])[1]?.content ?? "";
      assert.match(contextoCrm,/"expediente_aberto":/);
    }
    const saida = resposta ? "resposta fixture" : triagem ? "TRIAGEM_OU_TRANSFERENCIA" :
      opcao.startsWith("categoria invalida") ? "SEM_CATEGORIA" : "DUVIDA_INSTITUCIONAL";
    passos.push("modelo");
    if (triagem && resposta && opcao !== "triagem conversa") {
      if (expediente?.nominal) {
        const pedidoTexto = JSON.stringify(pedido.messages);
        assert.match(pedidoTexto,/LISTA_DE_ATENDENTES.*Ana Souza/);
        assert.match(pedidoTexto,/conversa anterior/);
        if (expediente.nominal==="ambiguo") {
          assert.match(pedidoTexto,/Ana Silva/);
          return {choices:[{finish_reason:"stop",message:{content:"Qual Ana voce procura?"}}]};
        }
      }
      if (expediente?.escolhaSetor) {
        assert.match(JSON.stringify(pedido.tools),/transferir_para_setor/);
        const falas = JSON.stringify(pedido.messages);
        assert.match(falas,/LISTA_DE_SETORES.*Vendas/);
        assert.match(falas,/conversa anterior/);
        const setorId = expediente.escolhaSetor === "valida" ? setorVendas : atendente;
        return {choices:[{finish_reason:"tool_calls",message:{tool_calls:[{type:"function",
          function:{name:"transferir_para_setor",arguments:JSON.stringify({setorId})}}]}}]};
      }
      const atendenteId = expediente?.nominal==="id_inventado" ? setorVendas : expediente?.nominal==="unico" ? atendente
        : semEquipe || expediente || rodizio || opcao==="transferir lista sem escolha" ? null : atendente;
      return {choices:[{finish_reason:"tool_calls",message:{tool_calls:[{type:"function",
        function:{name:"transferir_atendimento",arguments:JSON.stringify({atendenteId})}}]}}]};
    }
    return {choices:[{message:{content:saida},finish_reason:"stop"}]};
  }}, "https://modelo.invalid", "fixture",false,false,respostaVazia);
  const processar = criarTurnoWebhook({SYNAPSE_TOKEN_INTERNO:"interno",AUTOMACAO_CONVERSA_LEMBRETE_RETORNO_TEXTO:"Retomar atendimento"}, {
    ...(buffer ? {buffer} : {}),
    ...(indicarDigitando ? {indicarDigitando} : {}),
    ...(vinculo ? {aguardarVinculo:vinculo.aguardar} : {}),
    ...(processarMidia ? {processarMidia} : {}),
    http, modelos:{modeloRouter:"router",modeloInstitucional:"gpt-6-luna",modeloTriagem:"gpt-6-luna"},
    listas:{enviar:async (n,lista) => { assert.equal(n,telefone); listas.push(lista); passos.push("lista"); return "lista-aceite"; }},
    ...(expediente ? {agora:()=>new Date("2026-11-27T23:00:00Z")} : {}),
    ...(expediente?.nominal || expediente?.distribuiFora ? {catalogoEquipe:{listarSetores:async()=>{
      consultasSetores++;
      if (expediente.catalogoSetores==="falha") throw new Error("CRM_SETORES_INDISPONIVEIS");
      if (expediente.catalogoSetores==="ausente") return [];
      return [{id:setorVendas,nome:"Vendas"}];
    },
      listarDestinosNominais:async()=>[{usuarioId:atendente,nome:"Ana Souza"},
        ...(expediente.nominal==="ambiguo" ? [{usuarioId:setorVendas,nome:"Ana Silva"}] : [])]}} : {}),
    memoria:{historico:async (lead,limite,atendimento,escopo) => {
      assert.deepEqual([lead,limite,atendimento],["lead-fixture",100,"at1"]);
      assert.equal(escopo,escopoMemoria ?? "LEAD");
      return expediente ? [{type:"human",content:"conversa anterior"}] : [];
    },registrarTurno:async (lead,_pergunta,_resposta,atendimento) => {
      assert.equal(lead,"lead-fixture"); assert.equal(atendimento,"at1"); passos.push("memoria");
    },
      resetar:async () => { throw new Error("Nao deve resetar em turnos comuns"); }},
    agente:{ modelo, prompts:{listarPrompts:async () => [...Object.values(chavesPrompt).map(chave=>({chave,valor:"prompt fixture"})),
      ...(escopoMemoria ? [{chave:chaveEscopoMemoria,valor:escopoMemoria}] : [])]},
      canal:{enviar:async (n,_texto,_observar,opcoes) => {
        assert.equal(n, telefone);
        digitandoNosEnvios.push(opcoes?.digitando === true);
        passos.push("canal");
        if (opcao==="provedor indisponivel") throw new Error("HTTP_400");
        return "aceite";
      }} },
  });
  return {passos,processar,listas,registros,digitandoNosEnvios,consultasSetores:()=>consultasSetores};
}

test("conversa consulta o escopo escolhido e grava a fala com o atendimento do CRM",async()=>{
  const {processar,passos}=simular("",undefined,undefined,undefined,undefined,undefined,"ATENDIMENTO");
  const decisoes:string[]=[];
  assert.equal(await processar("job",mensagem!,d=>decisoes.push(d)),"ENVIADO_E_REGISTRADO");
  assert.ok(decisoes.includes("MEMORIA_POR_ATENDIMENTO"));
  assert.equal(passos.at(-1),"memoria");
});

test("atendimento finalizado cancela seu buffer sem chamar o agente",async()=>{
  const cancelados:string[]=[];
  const {processar,passos}=simular("finalizado",{
    adicionar:async()=>{assert.fail("nao acumular mensagem finalizada");},
    cancelar:async(at)=>{cancelados.push(at);},
  });
  assert.equal(await processar("job",mensagem!),"ATENDIMENTO_FORA_DA_IA");
  assert.deepEqual(cancelados,["at1"]);
  assert.deepEqual(passos,[]);
});

test("duas entradas ficam no buffer; somente o lote gera resposta e registro", async () => {
  const fila:MensagemRecebida[] = [];
  const {passos,processar,registros} = simular("",{adicionar:async (at,m) => {
    assert.equal(at,"at1");fila.push(m);
  },cancelar:async()=>{}});
  const proxima:MensagemRecebida = {...mensagem!,conteudo:{tipo:"texto",texto:"mais uma info"}};
  assert.equal(await processar("entrada-1",mensagem!),"CONVERSA_AGUARDANDO_BUFFER");
  assert.equal(await processar("entrada-2",proxima),"CONVERSA_AGUARDANDO_BUFFER");
  assert.equal(fila.length,2);
  assert.deepEqual(passos,[]);
  const prepararTexto = async () => fila.map(m=>m.conteudo.tipo==="texto" ? m.conteudo.texto : "").join("\n");
  assert.equal(await processar("job",proxima,undefined,{vigente:async()=>true,prepararTexto}),"ENVIADO_E_REGISTRADO");
  assert.deepEqual(passos,["modelo","modelo","reserva","canal","registro","memoria"]);
  assert.equal((registros[0] as {chaveDeEnvio:string}).chaveDeEnvio,"conversa:job");
  await assert.rejects(processar("job",proxima,undefined,{vigente:async()=>false,
    prepararTexto:async()=>assert.fail("lote cancelado nao baixa midia")}),/BUFFER_LOTE_SUPERADO/);
});

test("audio espera o vinculo e a transcricao antes de entrar no buffer", {timeout:3000}, async () => {
  const fila:MensagemRecebida[] = [];
  const esperas:number[] = [];
  let avisarInicio!: () => void;
  const iniciada = new Promise<void>(resolver=>{ avisarInicio = resolver; });
  let liberarTranscricao!: (texto:string) => void;
  const transcricao = new Promise<string>(resolver=>{ liberarTranscricao = resolver; });
  const {passos,processar} = simular("",{
    adicionar:async (at,m) => { assert.equal(at,"at1"); fila.push(m); },
    adicionarMidia:async (at,m,preparar) => {
      assert.equal(at,"at1");
      assert.equal(m.conteudo.tipo,"midia");
      const textoPreparado = await preparar(false);
      fila.push({...m,conteudo:{...m.conteudo,textoPreparado}});
    },
    cancelar:async()=>{},
  },undefined,undefined,{falhas:3,aguardar:async ms=>{esperas.push(ms);}},async m=>{
    assert.equal(m.mensagemId,"audio1"); avisarInicio();
    return transcricao;
  });
  const audio:MensagemRecebida = {...mensagem!,mensagemId:"audio1",conteudo:{tipo:"midia",formato:"audio"}};
  const pendente = processar("audio",audio);
  await iniciada;
  assert.deepEqual(esperas,[2000,2000,4000]);
  assert.equal(fila.length,0);
  assert.deepEqual(passos,[]);
  liberarTranscricao("Preciso de suporte");
  assert.equal(await pendente,"CONVERSA_AGUARDANDO_BUFFER");
  assert.equal(await processar("texto",mensagem!),"CONVERSA_AGUARDANDO_BUFFER");
  assert.deepEqual(fila.map(m=>m.mensagemId),["audio1","m1"]);
  const turno = processar("job",mensagem!,undefined,{vigente:async()=>true,prepararTexto:async()=>{
    const lote = await agruparMensagens(fila,async ()=>assert.fail("O audio ja foi transcrito"),()=>{});
    assert.equal(lote.conteudo.tipo,"texto");
    assert.equal(lote.conteudo.texto,"Preciso de suporte\noi");
    return lote.conteudo.texto;
  }});
  assert.equal(await turno,"ENVIADO_E_REGISTRADO");
  assert.deepEqual(passos,["modelo","modelo","reserva","canal","registro","memoria"]);
});

test("sem vinculo nao processa midia nem estende a espera para texto ou outros erros", async () => {
  const pdf:MensagemRecebida = {...mensagem!,conteudo:{tipo:"midia",formato:"documento"}};
  for (const [m,status,previstas] of [[pdf,404,[2000,2000,4000,4000]],[mensagem!,404,[2000,2000]],[pdf,401,[]]] as const) {
    const esperas:number[] = [];
    const {passos,processar} = simular("",{adicionar:async()=>assert.fail("Sem vinculo"),cancelar:async()=>{}},
      undefined,undefined,{falhas:9,status,aguardar:async ms=>{esperas.push(ms);}});
    await assert.rejects(processar("job",m),new RegExp("CRM_BUSCA_ATENDIMENTO_HTTP_"+status));
    assert.deepEqual(esperas,previstas);
    assert.deepEqual(passos,[]);
  }
});

test("repasse autenticado e repetido: um turno por identidade, reserva antes do envio e registro depois", async t => {
  const app = Fastify();
  t.after(() => app.close());
  const pendentes = new Map<string, MensagemRecebida>();
  const descartes: Descartes[] = [];
  let disponivel = true;
  registrarWebhookConversa(app, () => ({ numeros:new Set([telefone]), token:"fixture", adaptador,
    registrarDescartes:async d => { descartes.push(d); },
    enfileirar:async (id,m) => {
      if (!disponivel) throw new Error();
      if (pendentes.has(id)) return false;
      pendentes.set(id,m);
      return true;
    } }));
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
  assert.deepEqual(descartes,[{TIPO_IGNORADO:1},{FORA_DO_PUBLICO:1},{DUPLICADO:1}]);
  const {passos,processar} = simular();
  for (const m of pendentes.values()) assert.equal(await processar("job",m),"ENVIADO_E_REGISTRADO");
  assert.deepEqual(passos,["modelo","modelo","reserva","canal","registro","memoria"]);
});

test("repasse Evolution enfileira escolha do #sair e mantem o filtro do piloto", async t => {
  const app = Fastify();
  t.after(() => app.close());
  const encaminhadas: MensagemRecebida[] = [];
  const atendente = { usuarioId:"11111111-1111-4111-8111-111111111111", nome:"Ana" };
  const opcaoId = prepararListaSaida([atendente]).lista.opcoes[0]!.id;
  registrarWebhookConversa(app, () => ({ numeros:new Set([telefone]), token:"fixture", adaptador,
    registrarDescartes:async () => {},
    enfileirar:async (_id,m) => { encaminhadas.push(m); return true; } }));

  const enviar = (id: string, destino = telefone) => app.inject({
    method:"POST",url:rotaConversa,headers,payload:{...payload,data:{...payload.data,
      key:{...payload.data.key,id:"clique",remoteJid:destino + "@s.whatsapp.net"},
      message:{listResponseMessage:{title:"Ana",singleSelectReply:{selectedRowId:id}}},
    }},
  });
  assert.equal((await enviar("outra-lista:1")).statusCode,202);
  assert.equal((await enviar(opcaoId,"5511999990002")).statusCode,202);
  assert.equal(encaminhadas.length,0);
  assert.equal((await enviar(opcaoId)).statusCode,202);
  assert.deepEqual(encaminhadas.map(m=>m.conteudo),[
    {tipo:"clique",origem:"lista",opcaoId,rotulo:"Ana"},
  ]);
});

test("repasse Z-API enfileira a escolha da lista de recuperacao e rejeita lista desconhecida", async t => {
  const app = Fastify();
  t.after(() => app.close());
  const enfileiradas: MensagemRecebida[] = [];
  const descartes: Descartes[] = [];
  const opcaoId = opcoesTransferencia("interno",["z-api","hml",telefone,"at1"],undefined,prefixoOpcaoAjuda)
    .emitir("11111111-1111-4111-8111-111111111111");
  registrarWebhookConversa(app,()=>({numeros:new Set([telefone]),token:"fixture",adaptador:new EntradaZApi("hml"),
    registrarDescartes:async d=>{descartes.push(d);},
    enfileirar:async (_id,m)=>{enfileiradas.push(m);return true;},
  }));
  for (const [messageId, selectedRowId] of [["ignorada","outra-lista:1"],["clique",opcaoId]]) {
    const r = await app.inject({method:"POST",url:rotaConversa,headers,payload:{
      type:"ReceivedCallback",instanceId:"hml",fromMe:false,phone:telefone,momment:12345,messageId,
      referenceMessageId:"menu-de-recuperacao",listResponseMessage:{selectedRowId,title:"Ana"},
    }});
    assert.equal(r.statusCode,202);
  }
  assert.deepEqual(descartes,[{TIPO_IGNORADO:1}]);
  assert.deepEqual(enfileiradas.map(m=>m.conteudo),[{tipo:"clique",origem:"lista",opcaoId,rotulo:"Ana"}]);
});

test("triagem recebe a ferramenta e pode conversar sem aciona-la", async () => {
  const {passos,processar} = simular("triagem conversa");
  const decisoes: string[] = [];
  assert.equal(await processar("job",mensagem!,d=>decisoes.push(d)),"ENVIADO_E_REGISTRADO");
  assert.deepEqual(decisoes,["ROUTER_TRIAGEM_OU_TRANSFERENCIA","CAMINHO_TRIAGEM",
    "ENVIO_ACEITO_PELO_PROVEDOR","REGISTRO_CONCLUIDO_NO_CRM"]);
  assert.deepEqual(passos,["modelo","modelo","reserva","canal","registro","memoria"]);
});

test("classificacao invalida preserva o erro e oferece lista funcional mesmo no rodizio", async () => {
  const {passos,processar,listas} = simular("categoria invalida");
  const decisoes: string[] = [];
  await assert.rejects(processar("job",mensagem!,d=>decisoes.push(d)),/INTENCAO_NAO_RECONHECIDA/);
  assert.deepEqual(passos,["modelo","reserva","lista","registro"]);
  assert.ok(decisoes.includes("FALHA_CONVERSA_LISTA_ENVIADA"));
  const lista = listas[0]!;
  assert.doesNotMatch(lista.texto,/INTENCAO_NAO_RECONHECIDA/);
  const clique:MensagemRecebida = {...mensagem!,mensagemId:"clique1",
    conteudo:{tipo:"clique",origem:"lista",opcaoId:lista.opcoes[0]!.id,rotulo:"Ana"}};
  assert.equal(await processar("clique",clique),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(passos,["modelo","reserva","lista","registro","transferencia"]);
});

test("HTTP 200 sem texto nem ferramenta envia uma lista com o texto editavel, mantendo o erro no painel", async () => {
  const {passos,processar,listas,registros} = simular("resposta vazia");
  const decisoes: string[] = [];
  await assert.rejects(processar("job",mensagem!,d=>decisoes.push(d)),/AGENTE_RESPOSTA_INCOMPLETA/);
  assert.deepEqual(passos,["modelo","modelo","reserva","lista","registro"]);
  assert.equal(listas.length,1);
  assert.equal(listas[0]!.texto,"Pode repetir ou escolher um atendente?");
  assert.deepEqual(listas[0]!.opcoes.map(o=>o.titulo),["Ana"]);
  assert.equal((registros[0] as {conteudo:string}).conteudo,listas[0]!.texto);
  assert.ok(decisoes.includes("FALHA_CONVERSA_LISTA_ENVIADA"));
});

test("texto cadastrado acima do limite interativo nao impede o envio da lista", async () => {
  const {processar,listas} = simular("resposta vazia com aviso longo");
  await assert.rejects(processar("job",mensagem!),/AGENTE_RESPOSTA_INCOMPLETA/);
  assert.equal(listas[0]!.texto,"a".repeat(1022) + "\u2026");
});

test("recuperacao sem equipe avisa em texto; se um humano ja assumiu, nao envia", async () => {
  const semEquipe = simular("categoria invalida sem equipe");
  await assert.rejects(semEquipe.processar("job",mensagem!),/INTENCAO_NAO_RECONHECIDA/);
  assert.deepEqual(semEquipe.passos,["modelo","reserva","canal","registro"]);
  assert.deepEqual(semEquipe.digitandoNosEnvios,[false]);
  assert.match((semEquipe.registros[0] as {conteudo:string}).conteudo,/atendentes dispon/);
  const assumido = simular("categoria invalida assumido");
  await assert.rejects(assumido.processar("job",mensagem!),/INTENCAO_NAO_RECONHECIDA/);
  assert.deepEqual(assumido.passos,["modelo"]);
});

test("digitando da Meta usa o ID de entrada e falha sem impedir o turno", async () => {
  const chamadas: unknown[] = [];
  const indicar = criarIndicadorDigitando({tipo:"meta",base:"https://meta.invalid/v1",numero:"canal",token:"fixture"},
    {async chamar(url,headers,corpo) { chamadas.push({url,headers,corpo}); throw new Error("INDICADOR_FALHOU"); }})!;
  const m: MensagemRecebida = {...mensagem!, provedor:"meta",instancia:"canal",mensagemId:"wamid.fixture"};
  await indicar({...m,instancia:"outro"});
  const {processar} = simular("",undefined,undefined, () => indicar(m));
  assert.equal(await processar("job",mensagem!),"ENVIADO_E_REGISTRADO");
  assert.deepEqual(chamadas,[{url:"https://meta.invalid/v1/canal/messages",headers:{Authorization:"Bearer fixture"},
    corpo:{messaging_product:"whatsapp",status:"read",message_id:"wamid.fixture",typing_indicator:{type:"text"}}}]);
});

test("digitando da Evolution e independente do envio e respeita provedor e instancia", {timeout:1000}, async () => {
  const chamadas: unknown[] = [];
  let concluir!: () => void;
  const pendente = new Promise<void>(resolver => { concluir = resolver; });
  const indicar = criarIndicadorDigitando({tipo:"evolution",base:"https://evolution.invalid",instancia:"hml",token:"fixture"},
    {async chamar(url,headers,corpo) { chamadas.push({url,headers,corpo}); await pendente; return {presence:"composing"}; }})!;
  await indicar({...mensagem!,instancia:"outra"});
  await indicar({...mensagem!,provedor:"z-api"});
  const {processar,digitandoNosEnvios} = simular("",undefined,undefined,indicar);
  try {
    assert.equal(await processar("job",mensagem!),"ENVIADO_E_REGISTRADO");
    assert.deepEqual(digitandoNosEnvios,[true]);
    assert.deepEqual(chamadas,[{url:"https://evolution.invalid/chat/sendPresence/hml",headers:{apikey:"fixture"},
      corpo:{number:telefone,delay:3000,presence:"composing"}}]);
  } finally { concluir(); }
});

test("lote Meta contabiliza itens ignorados mesmo quando tem texto elegivel", async t => {
  const app = Fastify();
  t.after(() => app.close());
  const descartes: Descartes[] = [];
  const recebidas: string[] = [];
  registrarWebhookConversa(app,()=>({numeros:new Set([telefone]),token:"fixture",adaptador:new EntradaMeta("canal"),
    registrarDescartes:async d=>{descartes.push(d);},
    enfileirar:async (_id,m)=>{recebidas.push(m.mensagemId);return true;},
  }));
  const r = await app.inject({method:"POST",url:rotaConversa,headers,payload:{
    object:"whatsapp_business_account",entry:[{changes:[{field:"messages",value:{
      metadata:{phone_number_id:"canal"},messages:[
        {id:"m1",from:telefone,type:"text",text:{body:"oi"}},
        {id:"m2",from:telefone,type:"unsupported"},
        {id:"m3",from:telefone,type:"unsupported"},
      ],
    }}]}],
  }});
  assert.equal(r.statusCode,202);
  assert.deepEqual(recebidas,["m1"]);
  assert.deepEqual(descartes,[{TIPO_IGNORADO:2}]);
});

test("triagem transfere por escolha ou rodizio; nao confirma sem retorno do CRM nem troca lista por rodizio", async () => {
  for (const opcao of ["transferir especifico","transferir rodizio"]) {
    const {passos,processar} = simular(opcao);
    assert.equal(await processar("job",mensagem!),"TRANSFERIDO_NO_CRM");
    assert.deepEqual(passos,["modelo","modelo","transferencia","memoria"]);
  }
  const semConfirmacao = simular("transferir sem confirmacao");
  await assert.rejects(semConfirmacao.processar("job",mensagem!),/TRANSFERENCIA_NAO_CONFIRMADA/);
  assert.ok(!semConfirmacao.passos.includes("canal"));
  assert.equal(semConfirmacao.listas.length,1);
  const lista = simular("transferir lista sem escolha");
  assert.equal(await lista.processar("job",mensagem!),"LISTA_ATENDENTES_ENVIADA");
  assert.ok(!lista.passos.includes("transferencia"));
  const opcaoId = lista.listas[0]!.opcoes[0]!.id;
  const clique:MensagemRecebida = {...mensagem!,mensagemId:"clique1",
    conteudo:{tipo:"clique",origem:"lista",opcaoId,rotulo:"Ana"}};
  const adulterado:MensagemRecebida = {...clique,conteudo:{tipo:"clique",origem:"lista",rotulo:"Ana",
    opcaoId:opcaoId.slice(0,-1)+(opcaoId.endsWith("x")?"y":"x")}};
  assert.equal(await lista.processar("invalido",adulterado),"OPCAO_ATENDENTE_INVALIDA_OU_EXPIRADA");
  assert.equal(await lista.processar("clique",clique),"TRANSFERIDO_NO_CRM");
  assert.equal(lista.passos.filter(p=>p==="modelo").length,2,"o clique nao chama a IA");
});

test("lista sem atendente so envia aviso quando configurado no CRM", async () => {
  for (const comAviso of [false,true]) {
    const {passos,processar} = simular(comAviso ? "transferir sem equipe com aviso" : "transferir sem equipe");
    const decisoes: string[] = [];
    assert.equal(await processar("job",mensagem!,d=>decisoes.push(d)),
      comAviso ? "SEM_ATENDENTE_COM_AVISO" : "SEM_ATENDENTE_SEM_AVISO_CONFIGURADO");
    assert.deepEqual(decisoes,["ROUTER_TRIAGEM_OU_TRANSFERENCIA","CAMINHO_TRIAGEM",
      "FERRAMENTA_TRANSFERENCIA_ACIONADA","TRANSFERENCIA_POR_LISTA","LISTA_SEM_ATENDENTES_ELEGIVEIS",
      ...(comAviso ? ["ENVIO_ACEITO_PELO_PROVEDOR","REGISTRO_CONCLUIDO_NO_CRM"] : [])]);
    assert.equal(passos.includes("canal"),comAviso);
    assert.equal(passos.includes("registro"),comAviso);
  }
});

test("lembrete retorna cinco minutos depois da proxima abertura no fuso do filho", () => {
  const periodos = lerExpedienteFaq([{pergunta:"Qual o horario?",resposta:"Segunda a sexta das 8h as 18h, sabado das 8h as 12h. Domingo fechado."}]);
  assert.equal(periodos.length,6);
  assert.equal(retornoExpediente(new Date("2026-11-27T23:00:00Z"),"America/Sao_Paulo",periodos)?.toISOString(),
    "2026-11-28T11:05:00.000Z");
  assert.equal(retornoExpediente(new Date("2026-11-27T15:00:00Z"),"America/Sao_Paulo",periodos),null);
});

test("expediente do CRM tem precedencia; FAQ de entrega nao e usada como expediente", () => {
  const agora = new Date("2026-11-27T23:00:00Z");
  const faq = [{pergunta:"Qual o horario de entrega?",resposta:"Segunda a sexta 8h as 18h"},
    {pergunta:"Qual o horario de atendimento?",resposta:"Segunda a sexta 8h as 22h"}];
  assert.equal(decidirExpediente(agora,"America/Sao_Paulo",[],faq).aberto,true);
  assert.equal(decidirExpediente(agora,"America/Sao_Paulo",[],faq.slice(0,1)).aberto,null);
  const cfg = ["inicio","fim","sex"].map((chave,i)=>({chave:"alerta.horario_cliente."+chave,valor:["08:00","18:00","fechado"][i]}));
  const horario = decidirExpediente(agora,"America/Sao_Paulo",cfg,faq);
  assert.equal(horario.fonte,"CRM");
  assert.equal(horario.aberto,false);
  assert.equal(horario.retorno?.toISOString(),"2026-11-28T11:05:00.000Z");
});

test("fora do expediente o modelo escolhe pelo nome em texto livre sem regex; ambiguo nao transfere", async () => {
  const pedir = (texto:string):MensagemRecebida=>({...mensagem!,conteudo:{tipo:"texto",texto}});
  const semNome = simular("transferir fora",undefined,{});
  assert.equal(await semNome.processar("job",pedir("Quero falar com um atendente")),"FORA_EXPEDIENTE_COM_AVISO");
  assert.ok(!semNome.passos.includes("transferencia"));
  const ambiguo = simular("transferir fora",undefined,{nominal:"ambiguo"});
  assert.equal(await ambiguo.processar("job",pedir("A Ana pode continuar comigo?")),"ENVIADO_E_REGISTRADO");
  assert.ok(!ambiguo.passos.includes("transferencia"));
  const semCatalogo = simular("transferir fora",undefined,{nominal:"id_inventado"});
  await assert.rejects(semCatalogo.processar("job",pedir("A Ana pode continuar comigo?")),/DESTINO_TRANSFERENCIA_NAO_PERMITIDO/);
  assert.ok(!semCatalogo.passos.includes("transferencia"));
  const s = simular("transferir fora",undefined,{nominal:"unico"});
  const pedido = pedir("Oi! Era com a Ana Souza que eu tava vendo aquilo... consegue me passar pra ela?");
  const etapas:string[]=[];
  assert.equal(await s.processar("job",pedido,e=>etapas.push(e)),"TRANSFERIDO_COM_LEMBRETE_E_AVISO");
  assert.deepEqual(s.passos,["modelo","modelo","transferencia","lembrete","reserva","canal","registro","memoria"]);
  assert.ok(etapas.includes("HORARIO_FONTE_CRM") && etapas.includes("LEMBRETE_RETORNO_CONFIRMADO_NO_CRM"));
  const falha = simular("transferir fora",undefined,{falharLembrete:true,nominal:"unico"});
  await assert.rejects(falha.processar("job",pedido),/TRANSFERIDO_LEMBRETE_NAO_CONFIRMADO/);
  assert.ok(falha.passos.includes("registro"),"confirma a transferencia apesar da falha de lembrete");
});

test("fora do expediente, a IA recebe o catalogo e encaminha por setor com o vinculo ligado", async () => {
  const m:MensagemRecebida = {...mensagem!,conteudo:{tipo:"texto",texto:"Queria conversar com alguem sobre o valor antes de fechar"}};
  const s = simular("transferir fora",undefined,{distribuiFora:true,escolhaSetor:"valida",vinculado:true});
  const etapas:string[] = [];
  assert.equal(await s.processar("job",m,e=>etapas.push(e)),"TRANSFERIDO_COM_LEMBRETE_E_AVISO");
  assert.ok(etapas.includes("TRANSFERENCIA_FORA_EXPEDIENTE_POR_SETOR"));
  assert.deepEqual(s.passos.slice(2),["transferencia","lembrete","reserva","canal","registro","memoria"]);
  assert.equal(s.consultasSetores(),1);
});

test("setor indisponivel envia lista de fallback, sem atribuir no rodizio global", async () => {
  const m:MensagemRecebida = {...mensagem!,conteudo:{tipo:"texto",texto:"Quero um orcamento, preciso de um atendente"}};
  const s = simular("transferir fora",undefined,{distribuiFora:true,escolhaSetor:"valida",recusado:true});
  assert.equal(await s.processar("job",m),"LISTA_ATENDENTES_ENVIADA");
  assert.match(s.listas[0]!.texto,/atendente vinculado/);
  assert.deepEqual(s.passos.slice(2),["transferencia","reserva","lista","registro","memoria"]);
  const clique:MensagemRecebida = {...m,mensagemId:"clique1",conteudo:{tipo:"clique",origem:"lista",
    opcaoId:s.listas[0]!.opcoes[0]!.id,rotulo:"Ana"}};
  assert.equal(await s.processar("clique",clique),"TRANSFERIDO_COM_LEMBRETE_E_AVISO");
  const setorDesativado = simular("transferir fora",undefined,{
    distribuiFora:true,escolhaSetor:"valida",recusado:"setor",
  });
  assert.equal(await setorDesativado.processar("job",m),"LISTA_ATENDENTES_ENVIADA");
});

test("sem setor ou atendentes, o fallback nao tenta o rodizio global nem envia lista vazia", async () => {
  const m:MensagemRecebida = {...mensagem!,conteudo:{tipo:"texto",texto:"Quero falar com um atendente"}};
  const s = simular("transferir fora",undefined,{distribuiFora:true,semEquipe:true});
  assert.equal(await s.processar("job",m),"FORA_EXPEDIENTE_FALLBACK_SEM_EQUIPE");
  assert.deepEqual(s.passos.slice(2),["reserva","canal","registro","memoria"]);
  assert.equal(s.consultasSetores(),1);
});

test("sem setor claro, com ID inventado ou com falha no catalogo, oferece a lista sem transferir", async () => {
  const casos = [{}, {escolhaSetor:"inventada"}, {catalogoSetores:"ausente"}, {catalogoSetores:"falha"}] as const;
  for (const caso of casos) {
    const s = simular("transferir fora",undefined,{distribuiFora:true,...caso});
    const etapas:string[] = [];
    assert.equal(await s.processar("job",mensagem!,e=>etapas.push(e)),"LISTA_ATENDENTES_ENVIADA");
    assert.ok(!s.passos.includes("transferencia"));
    assert.equal(s.consultasSetores(),1);
    assert.equal(etapas.includes("TRANSFERENCIA_FORA_EXPEDIENTE_CATALOGO_INDISPONIVEL"),
      "catalogoSetores" in caso && caso.catalogoSetores==="falha");
  }
});

test("JSON invalido nao silencia a conversa e o institucional nao consulta setores", async () => {
  const invalido = simular("",undefined,{configFora:'{"ativa":"true"}'});
  const etapas:string[] = [];
  assert.equal(await invalido.processar("job",mensagem!,e=>etapas.push(e)),"ENVIADO_E_REGISTRADO");
  assert.ok(etapas.includes("DISTRIBUICAO_FORA_EXPEDIENTE_INVALIDA"));
  const institucional = simular("",undefined,{distribuiFora:true});
  assert.equal(await institucional.processar("job",mensagem!),"ENVIADO_E_REGISTRADO");
  assert.equal(institucional.consultasSetores(),0);
});

test("aviso configurado e enviado e registrado so depois da transferencia confirmada", async () => {
  for (const opcao of ["transferir com aviso","transferir rodizio com aviso"]) {
    const {passos,processar} = simular(opcao);
    assert.equal(await processar("job",mensagem!),"TRANSFERIDO_COM_AVISO_REGISTRADO");
    assert.deepEqual(passos,["modelo","modelo","transferencia","reserva","canal","registro","memoria"]);
  }
});

test("nao envia se a equipe assumiu ou a reserva existe; aceite com CRM indisponivel nao repete o envio", async () => {
  for (const [opcao,codigo,envios] of [
    ["assumido","ATENDIMENTO_MUDOU",0],["reservado","RESERVA_NAO_CONCEDIDA",0],
    ["registro indisponivel","ENVIADO_REGISTRO_CRM_PENDENTE",1],
  ] as const) {
    const {passos,processar,listas} = simular(opcao);
    await assert.rejects(processar("job",mensagem!),new RegExp(codigo));
    assert.equal(passos.filter(p=>p==="canal").length,envios);
    assert.equal(listas.length,0);
  }
});

test("o painel diferencia falha do provedor de falha no registro depois do aceite", async () => {
  for (const [opcao,codigo,aceite] of [
    ["provedor indisponivel","PROVEDOR_TEXTO_HTTP_400",false],
    ["registro indisponivel","ENVIADO_REGISTRO_CRM_PENDENTE",true],
  ] as const) {
    const {passos,processar} = simular(opcao);
    const decisoes: string[] = [];
    await assert.rejects(processar("job",mensagem!,d=>decisoes.push(d)),new RegExp(codigo));
    assert.equal(decisoes.includes("ENVIO_ACEITO_PELO_PROVEDOR"),aceite);
    assert.equal(passos.includes("registro"),aceite);
    assert.ok(!decisoes.includes("REGISTRO_CONCLUIDO_NO_CRM"));
  }
});
