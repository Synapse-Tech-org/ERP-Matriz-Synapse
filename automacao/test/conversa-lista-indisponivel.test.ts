import assert from "node:assert/strict";
import test from "node:test";
import { criarTurnoWebhook } from "../src/conversa/agente/turno-webhook.js";
import { ModeloDeAtendimento } from "../src/conversa/agente/modelo.js";
import { chavesPrompt } from "../src/conversa/agente/prompts.js";
import { lerDecisoesConversa, type DecisaoConversa } from "../src/conversa/decisoes.js";
import type { MensagemRecebida } from "../src/conversa/entrada.js";
import type { ListaConversa } from "../src/conversa/envio-lista.js";
import type { PedidoMensagem } from "../src/followup/contratos.js";
import { FalhaIntegracao, type TransporteJson } from "../src/followup/http.js";

const ana = {usuarioId:"20000000-0000-4000-8000-000000000001",nome:"Ana"};
const bia = {usuarioId:"20000000-0000-4000-8000-000000000002",nome:"Bia"};
const cris = {usuarioId:"20000000-0000-4000-8000-000000000003",nome:"Cris"};
const entrada:MensagemRecebida = {
  provedor:"meta",instancia:"fixture",telefone:"5511999990001",mensagemId:"inicial",mensagemRespondidaId:null,
  conteudo:{tipo:"texto",texto:"Quero falar com um atendente"},
};
const TEXTO_PADRAO = "Bia não está disponível agora, mas temos outros atendentes disponíveis. Como prefere continuar?";

interface Opcoes {
  soDisponiveis?: "true" | "false" | undefined;
  politica?: string | undefined;
  porLista?: boolean;
  equipe?: Array<Record<string, unknown>>;
  semBotoes?: boolean;
  semListas?: boolean;
  mensagemCrm?: string;
  perfilCrm?: Array<{chave:string;valor:string}>;
  perfilBanco?: Array<{chave:string;valor:string}>;
  fila?: boolean;
}

function fixture(o: Opcoes = {}) {
  const estado = {
    soDisponiveis: o.soDisponiveis, politica: o.politica, porLista: o.porLista ?? true,
    equipe: o.equipe ?? [{...ana,disponivel:true},{...bia,disponivel:false}],
    agora: new Date("2026-12-04T15:00:00Z"),
  };
  const urlsEquipe:string[] = [], transferencias:Array<{rota:string;corpo:unknown}> = [];
  const listas:ListaConversa[] = [], botoes:PedidoMensagem[] = [], textos:string[] = [], registros:unknown[] = [];
  const filaChamadas:unknown[] = [], decisoes:DecisaoConversa[] = [], pedidosModelo:string[] = [], cards:string[] = [];
  let transferido = false, pendencia: {opcoes:string[];conteudo:string} | undefined;
  const http:TransporteJson = {chamar:async(url,_h,corpo,observador)=>{
    if (url.includes("/mensagens-recebidas/atendimento?"))
      return {atendimentoId:"at1",leadId:"lead-fixture",ativo:true,status:transferido?"EM_ATENDIMENTO":"EM_IA"};
    if (url.endsWith("/automation-config")) return {parametros:[
      {chave:"transferencia.por_lista",valor:String(estado.porLista)},
      ...(estado.soDisponiveis ? [{chave:"ia.distribuicao.lista.so_disponiveis",valor:estado.soDisponiveis}] : []),
      ...(estado.politica ? [{chave:"ia.distribuicao.lista.atendente_indisponivel",valor:estado.politica}] : []),
      ...(o.fila ? [{chave:"ia.distribuicao.fila_aguardando_humano",valor:"true"}] : []),
      ...(o.perfilCrm ?? []),
    ]};
    if (url.includes("/atendentes/disponiveis")) {
      urlsEquipe.push(url);
      return url.includes("incluirIndisponiveis=true") ? estado.equipe : estado.equipe.filter(a=>a.disponivel!==false);
    }
    if (url.endsWith("/faq/ativas")) return [];
    if (url.endsWith("/mensagens-sistema")) return o.mensagemCrm
      ? [{chave:"ATENDENTE_ESCOLHIDO_INDISPONIVEL",texto:o.mensagemCrm}] : [];
    if (url.endsWith("/envios-automacao/reservas")) return {atendimentoId:"at1",novaReserva:true,...corpo as object};
    if (url.endsWith("/mensagens-enviadas")) { registros.push(corpo); return {}; }
    if (o.fila && url.endsWith("/transferir-proximo-humano")) throw new FalhaIntegracao("HTTP_409_SEM_ATENDENTE_ONLINE",409);
    if (url.endsWith("/at1/transferir") || url.endsWith("/transferir-proximo-humano")) {
      transferencias.push({rota:url.split("/").pop()!,corpo});
      const explicito = url.endsWith("/at1/transferir");
      const destino = explicito ? (corpo as {atendenteId:string}).atendenteId : ana.usuarioId;
      transferido = true;
      return {atendimentoId:"at1",status:"EM_ATENDIMENTO",atendenteId:destino,atendenteNome:"Nome CRM"};
    }
    if (url.endsWith("/aguardar-atendente")) { filaChamadas.push(corpo); observador?.({http:202,tentativas:1,duracaoMs:0,partesJson:0} as never); }
    if (url.endsWith("/aguardar-atendente")) return {atendimentoId:"at1",resultado:"AGUARDANDO",dentroDoExpediente:true,
      primeiraVez:true,aguardandoDesde:"2026-12-04T15:00:00Z"};
    throw new Error("ROTA_INESPERADA " + url);
  }};
  const modelo = new ModeloDeAtendimento({chamar:async(_url,_h,corpo)=>{
    const pedido = corpo as {tools?:unknown;messages:unknown};
    if (!pedido.tools) return {choices:[{finish_reason:"stop",message:{content:"TRIAGEM_OU_TRANSFERENCIA"}}]};
    pedidosModelo.push(JSON.stringify(pedido.messages));
    return {choices:[{finish_reason:"tool_calls",message:{tool_calls:[{type:"function",
      function:{name:"transferir_atendimento",arguments:JSON.stringify({atendenteId:null})}}]}}]};
  }},"http://modelo","fixture");
  const processar = criarTurnoWebhook({SYNAPSE_TOKEN_INTERNO:"fixture"},{
    handoffCrm:o.fila === true,
    agente:{modelo,prompts:{listarPrompts:async()=>[...Object.values(chavesPrompt).map(chave=>({chave,valor:"teste"})),
      ...(o.perfilBanco ?? [])]},
      canal:{enviar:async(_t,texto)=>{textos.push(texto);return "wamid.texto";}}},
    modelos:{modeloRouter:"router",modeloInstitucional:"institucional",modeloTriagem:"triagem"},
    memoria:{historico:async()=>[],registrarTurno:async()=>{},resetar:async()=>{}},
    http,agora:()=>estado.agora,
    ...(o.semListas ? {} : {listas:{enviar:async(_t,l)=>{listas.push(l);return "wamid.lista";}}}),
    ...(o.semBotoes ? {} : {enviarBotoes:async p=>{botoes.push(p);return "wamid.botoes";}}),
    cardChatbot:{
      habilitado:async()=>true,
      crm:{registrar:async(_at,_chave,conteudo)=>{cards.push(conteudo);
        return {resultado:"CARD_CHATBOT_REGISTRADO" as const,http:200,tentativas:1};}},
      pendentes:{
        guardar:async(_at,opcoes,conteudo)=>{pendencia={opcoes:opcoes.map(x=>x.id),conteudo};},
        retirar:async(_at,opcao)=>{
          if (!pendencia?.opcoes.includes(opcao)) return undefined;
          const c = pendencia.conteudo; pendencia = undefined; return c;
        },
        limpar:async()=>{pendencia=undefined;},
      },
    },
  });
  const registrar = (d:DecisaoConversa)=>{decisoes.push(d);};
  const clique = (id:string,origem:"lista"|"botao"="lista",mensagemId="clique"):MensagemRecebida =>
    ({...entrada,mensagemId,conteudo:{tipo:"clique",origem,opcaoId:id,rotulo:"rotulo nao confiavel"}});
  const mostrarLista = async () => {
    assert.equal(await processar("turno",entrada,registrar),"LISTA_ATENDENTES_ENVIADA");
    return listas[0]!;
  };
  const idDe = (titulo:string) => listas[0]!.opcoes.find(op=>op.titulo===titulo)!.id;
  return {filaChamadas,estado,urlsEquipe,transferencias,listas,botoes,textos,registros,decisoes,pedidosModelo,cards,processar,registrar,
    clique,mostrarLista,idDe,semente:(opcoes:string[],conteudo:string)=>{pendencia={opcoes,conteudo};}};
}

test("padrao inalterado: sem a chave a lista so tem disponiveis e o endpoint e chamado sem parametro", async () => {
  const f = fixture();
  const lista = await f.mostrarLista();
  assert.deepEqual(lista.opcoes.map(x=>x.titulo),["Ana"]);
  assert.ok(f.urlsEquipe.every(u=>!u.includes("?")),f.urlsEquipe.join());
  const so = fixture({soDisponiveis:"true",politica:"OBRIGATORIO"});
  assert.deepEqual((await so.mostrarLista()).opcoes.map(x=>x.titulo),["Ana"]);
  assert.ok(so.urlsEquipe.every(u=>!u.includes("?")));
  assert.equal(await f.processar("c",f.clique(f.idDe("Ana"))),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{rota:"transferir",corpo:{atendenteId:ana.usuarioId}}]);
});

test("so_disponiveis=false: a lista inclui indisponiveis depois dos disponiveis, o contexto da IA segue so com disponiveis", async () => {
  const f = fixture({soDisponiveis:"false",equipe:[{...bia,disponivel:false},{...ana,disponivel:true},{...cris,disponivel:true}]});
  const lista = await f.mostrarLista();
  assert.deepEqual(lista.opcoes.map(x=>x.titulo),["Ana","Cris","Bia"]);
  assert.ok(f.urlsEquipe.some(u=>u.endsWith("?incluirIndisponiveis=true")));
  const pedido = f.pedidosModelo[0]!;
  assert.match(pedido,/atendentes_disponiveis\\":2/);
  assert.match(pedido,/LISTA_DE_ATENDENTES.*Ana/);
  assert.doesNotMatch(pedido,/LISTA_DE_ATENDENTES[^\]]*Bia/);
});

test("so_disponiveis=false limita a 10 linhas com disponiveis primeiro", async () => {
  const uuid = (n:number)=>`30000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
  const equipe = [
    ...Array.from({length:8},(_,i)=>({usuarioId:uuid(i),nome:`Off${i}`,disponivel:false})),
    ...Array.from({length:4},(_,i)=>({usuarioId:uuid(100+i),nome:`On${i}`,disponivel:true})),
  ];
  const lista = await fixture({soDisponiveis:"false",equipe}).mostrarLista();
  assert.equal(lista.opcoes.length,10);
  assert.deepEqual(lista.opcoes.slice(0,4).map(x=>x.titulo),["On0","On1","On2","On3"]);
});

test("so ha indisponiveis: a lista sai mesmo assim; sem ninguem na equipe inteira vale o aviso de sempre", async () => {
  const f = fixture({soDisponiveis:"false",equipe:[{...bia,disponivel:false}]});
  assert.deepEqual((await f.mostrarLista()).opcoes.map(x=>x.titulo),["Bia"]);
  const vazio = fixture({soDisponiveis:"false",equipe:[]});
  assert.equal(await vazio.processar("turno",entrada,vazio.registrar),"SEM_ATENDENTE_SEM_AVISO_CONFIGURADO");
  assert.deepEqual(vazio.listas,[]);
  const desligada = fixture({soDisponiveis:"false",equipe:[{...bia,disponivel:false}],porLista:false});
  assert.equal(await desligada.processar("turno",entrada,desligada.registrar),"SEM_ATENDENTE_SEM_AVISO_CONFIGURADO");
  assert.deepEqual(desligada.listas,[]);
});

test("OBRIGATORIO: transfere para o indisponivel com atendenteId explicito", async () => {
  const f = fixture({soDisponiveis:"false",politica:"OBRIGATORIO"});
  await f.mostrarLista();
  assert.equal(await f.processar("c",f.clique(f.idDe("Bia")),f.registrar),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{rota:"transferir",corpo:{atendenteId:bia.usuarioId}}]);
  assert.ok(f.decisoes.includes("LISTA_ATENDENTE_INDISPONIVEL_ESCOLHIDO"));
  assert.ok(f.decisoes.includes("LISTA_INDISPONIVEL_TRANSFERIDO_MESMO_ASSIM"));
  assert.deepEqual(f.botoes,[]);
});

test("NAO_OBRIGATORIO: vai para o proximo disponivel pela funcao sequencial; sem ninguem usa o tratamento existente", async () => {
  const f = fixture({soDisponiveis:"false",politica:"NAO_OBRIGATORIO"});
  await f.mostrarLista();
  assert.equal(await f.processar("c",f.clique(f.idDe("Bia")),f.registrar),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{rota:"transferir-proximo-humano",corpo:{}}]);
  assert.ok(f.decisoes.includes("LISTA_INDISPONIVEL_REDIRECIONADO_PARA_DISPONIVEL"));

  const sem = fixture({soDisponiveis:"false",politica:"NAO_OBRIGATORIO",equipe:[{...bia,disponivel:false}]});
  await sem.mostrarLista();
  assert.equal(await sem.processar("c",sem.clique(sem.idDe("Bia"))),"SEM_ATENDENTE_SEM_AVISO_CONFIGURADO");
  assert.deepEqual(sem.transferencias,[]);
});

test("ESCOLHA: pergunta com dois botoes e o texto padrao; 'Atendente disponivel' vai para o rodizio", async () => {
  const f = fixture({soDisponiveis:"false",politica:"ESCOLHA"});
  await f.mostrarLista();
  assert.equal(await f.processar("c",f.clique(f.idDe("Bia")),f.registrar),"LISTA_INDISPONIVEL_PERGUNTA_ENVIADA");
  assert.equal(f.botoes[0]?.texto,TEXTO_PADRAO);
  assert.deepEqual(f.botoes[0]?.botoes.map(b=>b.titulo),["Atendente disponível","Quero esse atendente"]);
  assert.ok(f.botoes[0]!.botoes.every(b=>[...b.titulo].length<=20));
  assert.equal((f.registros.at(-1) as {tipo:string}).tipo,"BOTOES");
  assert.deepEqual(f.transferencias,[]);
  assert.ok(f.decisoes.includes("LISTA_INDISPONIVEL_PERGUNTA_ENVIADA"));
  assert.equal(await f.processar("b",f.clique(f.botoes[0]!.botoes[0]!.id,"botao","b1"),f.registrar),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{rota:"transferir-proximo-humano",corpo:{}}]);
});

test("ESCOLHA: 'Quero esse atendente' transfere para o indisponivel; a lista tambem aceita os dois ids", async () => {
  const f = fixture({soDisponiveis:"false"});
  await f.mostrarLista();
  await f.processar("c",f.clique(f.idDe("Bia")));
  assert.equal(await f.processar("b",f.clique(f.botoes[0]!.botoes[1]!.id,"botao","b2")),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{rota:"transferir",corpo:{atendenteId:bia.usuarioId}}]);
  const l = fixture({soDisponiveis:"false",politica:"ESCOLHA"});
  await l.mostrarLista();
  await l.processar("c",l.clique(l.idDe("Bia")));
  assert.equal(await l.processar("b",l.clique(l.botoes[0]!.botoes[1]!.id,"lista","b3")),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(l.transferencias,[{rota:"transferir",corpo:{atendenteId:bia.usuarioId}}]);
});

test("ESCOLHA usa a mensagem ativa do CRM; variavel ausente cai no texto padrao", async () => {
  const f = fixture({soDisponiveis:"false",mensagemCrm:"Oi {nome}, {atendente} esta fora."});
  await f.mostrarLista();
  await f.processar("c",{...f.clique(f.idDe("Bia")),nomeContato:"Joana"});
  assert.equal(f.botoes[0]?.texto,"Oi Joana, Bia esta fora.");
  const sem = fixture({soDisponiveis:"false",mensagemCrm:"Oi {nome}, {atendente} esta fora."});
  await sem.mostrarLista();
  await sem.processar("c",sem.clique(sem.idDe("Bia")));
  assert.equal(sem.botoes[0]?.texto,TEXTO_PADRAO);
});

test("ESCOLHA sem outro atendente disponivel nao pergunta: segue o caminho nao obrigatorio", async () => {
  const f = fixture({soDisponiveis:"false",politica:"ESCOLHA",equipe:[{...bia,disponivel:false}]});
  await f.mostrarLista();
  assert.equal(await f.processar("c",f.clique(f.idDe("Bia"))),"SEM_ATENDENTE_SEM_AVISO_CONFIGURADO");
  assert.deepEqual(f.botoes,[]);
  assert.deepEqual(f.transferencias,[]);
});

test("ESCOLHA sem canal de botoes usa a lista; sem nenhum canal interativo cai no nao obrigatorio", async () => {
  const f = fixture({soDisponiveis:"false",semBotoes:true});
  await f.mostrarLista();
  assert.equal(await f.processar("c",f.clique(f.idDe("Bia"))),"LISTA_INDISPONIVEL_PERGUNTA_ENVIADA");
  assert.equal(f.listas.length,2);
  assert.deepEqual(f.listas[1]!.opcoes.map(x=>x.titulo),["Atendente disponível","Quero esse atendente"]);
  assert.equal(await f.processar("b",f.clique(f.listas[1]!.opcoes[1]!.id,"lista","b1")),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{rota:"transferir",corpo:{atendenteId:bia.usuarioId}}]);
});

test("ESCOLHA sem botoes nem lista cai no caminho nao obrigatorio", async () => {
  // A lista inicial vem de uma fixture com canal; o clique e processado por outra, sem nenhum canal interativo.
  const comCanal = fixture({soDisponiveis:"false"});
  await comCanal.mostrarLista();
  const id = comCanal.idDe("Bia");
  const sem = fixture({soDisponiveis:"false",semBotoes:true,semListas:true});
  assert.equal(await sem.processar("c",sem.clique(id)),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(sem.transferencias,[{rota:"transferir-proximo-humano",corpo:{}}]);
  assert.deepEqual(sem.botoes,[]);
});

test("botoes assinados: forjado, expirado, de outro atendimento e com assinatura trocada sao recusados", async () => {
  const f = fixture({soDisponiveis:"false"});
  await f.mostrarLista();
  await f.processar("c",f.clique(f.idDe("Bia")));
  const [outro,esse] = f.botoes[0]!.botoes.map(b=>b.id) as [string,string];
  const recusa = "LISTA_INDISPONIVEL_OPCAO_INVALIDA_OU_EXPIRADA";
  assert.equal(await f.processar("x1",f.clique(outro+"a","botao","x1")),recusa);
  assert.equal(await f.processar("x2",f.clique(esse.replace(bia.usuarioId,ana.usuarioId),"botao","x2")),recusa);
  // A assinatura de "outro" nao serve para "esse" e vice-versa.
  assert.equal(await f.processar("x3",f.clique("ia-indisp-esse:"+outro.split(":").slice(1).join(":"),"botao","x3")),recusa);
  assert.equal(await f.processar("x4",f.clique(f.idDe("Ana").replace("ia-atendente:","ia-indisp-esse:"),"botao","x4")),recusa);
  f.estado.agora = new Date("2026-12-04T15:31:00Z");
  assert.equal(await f.processar("x5",f.clique(esse,"botao","x5")),recusa);
  assert.deepEqual(f.transferencias,[]);
  const outroAtendimento = fixture({soDisponiveis:"false"});
  await outroAtendimento.mostrarLista();
  await outroAtendimento.processar("c",outroAtendimento.clique(outroAtendimento.idDe("Bia")));
  const alheio = {...outroAtendimento.clique(outroAtendimento.botoes[0]!.botoes[1]!.id,"botao","x6"),telefone:"5511999990002"};
  assert.equal(await f.processar("x6",alheio),recusa);
});

test("modo lista desligado entre a lista e o clique recusa o clique e o botao", async () => {
  const f = fixture({soDisponiveis:"false"});
  await f.mostrarLista();
  await f.processar("c",f.clique(f.idDe("Bia")));
  f.estado.porLista = false;
  assert.equal(await f.processar("b",f.clique(f.botoes[0]!.botoes[1]!.id,"botao","b1")),"MODO_LISTA_DESLIGADO");
  assert.equal(await f.processar("c2",f.clique(f.idDe("Bia"),"lista","c2")),"MODO_LISTA_DESLIGADO");
  assert.deepEqual(f.transferencias,[]);
});

test("quem ficou disponivel entre a lista e o clique e transferido normalmente; quem sumiu cai no aviso", async () => {
  const f = fixture({soDisponiveis:"false",politica:"NAO_OBRIGATORIO"});
  await f.mostrarLista();
  f.estado.equipe = [{...ana,disponivel:true},{...bia,disponivel:true}];
  assert.equal(await f.processar("c",f.clique(f.idDe("Bia"))),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{rota:"transferir",corpo:{atendenteId:bia.usuarioId}}]);

  const g = fixture({soDisponiveis:"false"});
  await g.mostrarLista();
  g.estado.equipe = [{...ana,disponivel:true}];
  assert.equal(await g.processar("c",g.clique(g.idDe("Bia"))),"SEM_ATENDENTE_SEM_AVISO_CONFIGURADO");
  assert.deepEqual(g.transferencias,[]);

  // No botao "esse", quem ficou disponivel tambem e transferido normalmente; quem sumiu e recusado.
  const h = fixture({soDisponiveis:"false"});
  await h.mostrarLista();
  await h.processar("c",h.clique(h.idDe("Bia")));
  h.estado.equipe = [{...ana,disponivel:true}];
  assert.equal(await h.processar("b",h.clique(h.botoes[0]!.botoes[1]!.id,"botao","b1")),"SEM_ATENDENTE_SEM_AVISO_CONFIGURADO");
  assert.deepEqual(h.transferencias,[]);
});

test("CRM antigo sem 'disponivel' trata todos como disponiveis", async () => {
  const f = fixture({soDisponiveis:"false",equipe:[{...ana},{...bia}]});
  assert.deepEqual((await f.mostrarLista()).opcoes.map(x=>x.titulo),["Ana","Bia"]);
  assert.equal(await f.processar("c",f.clique(f.idDe("Bia"))),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.transferencias,[{rota:"transferir",corpo:{atendenteId:bia.usuarioId}}]);
  assert.deepEqual(f.botoes,[]);
});

test("valor desconhecido da politica vale como ESCOLHA; lista desligada ignora as chaves", async () => {
  const f = fixture({soDisponiveis:"false",politica:"QUALQUER"});
  await f.mostrarLista();
  assert.equal(await f.processar("c",f.clique(f.idDe("Bia"))),"LISTA_INDISPONIVEL_PERGUNTA_ENVIADA");
  const d = fixture({soDisponiveis:"false",porLista:false});
  assert.equal(await d.processar("t",entrada),"TRANSFERIDO_NO_CRM");
  assert.ok(d.urlsEquipe.every(u=>!u.includes("?")));
});

test("o resumo do chatbot pendente sobrevive a pergunta e chega ao CRM depois do segundo clique", async () => {
  const f = fixture({soDisponiveis:"false"});
  await f.mostrarLista();
  f.semente([f.idDe("Ana"),f.idDe("Bia")],"RESUMO DO CHATBOT");
  await f.processar("c",f.clique(f.idDe("Bia")));
  assert.deepEqual(f.cards,[]);
  assert.equal(await f.processar("b",f.clique(f.botoes[0]!.botoes[1]!.id,"botao","b1")),"TRANSFERIDO_NO_CRM");
  assert.deepEqual(f.cards,["RESUMO DO CHATBOT"]);
  const g = fixture({soDisponiveis:"false"});
  await g.mostrarLista();
  g.semente([g.idDe("Ana"),g.idDe("Bia")],"RESUMO 2");
  await g.processar("c",g.clique(g.idDe("Bia")));
  await g.processar("b",g.clique(g.botoes[0]!.botoes[0]!.id,"botao","b1"));
  assert.deepEqual(g.cards,["RESUMO 2"]);
});

test("decisoes novas sao reconhecidas pelo leitor de decisoes", () => {
  const novas = ["LISTA_ATENDENTE_INDISPONIVEL_ESCOLHIDO","LISTA_INDISPONIVEL_PERGUNTA_ENVIADA",
    "LISTA_INDISPONIVEL_TRANSFERIDO_MESMO_ASSIM","LISTA_INDISPONIVEL_REDIRECIONADO_PARA_DISPONIVEL"];
  assert.deepEqual(lerDecisoesConversa([...novas,"INVENTADA"]),novas);
});

test("perfil do CRM sobrescreve o do banco; vazio mantem o do banco; invalido e ignorado sem quebrar", async () => {
  const banco = [{chave:"ia.perfil.nome",valor:"Do banco"},{chave:"ia.perfil.tom",valor:"Formal"}];
  // O prompt de sistema e a primeira mensagem da chamada de triagem; o perfil entra no prompt global.
  const capturar = async (crm:Array<{chave:string;valor:string}>) => {
    const sistemas:string[] = [];
    const modelo = new ModeloDeAtendimento({chamar:async(_u,_h,corpo)=>{
      const c = corpo as {tools?:unknown;messages:Array<{content:string}>};
      if (!c.tools) return {choices:[{finish_reason:"stop",message:{content:"TRIAGEM_OU_TRANSFERENCIA"}}]};
      sistemas.push(c.messages[0]!.content);
      return {choices:[{finish_reason:"stop",message:{content:"ola"}}]};
    }},"http://modelo","fixture");
    const turno = criarTurnoWebhook({SYNAPSE_TOKEN_INTERNO:"fixture"},{
      agente:{modelo,prompts:{listarPrompts:async()=>[...Object.values(chavesPrompt).map(chave=>({chave,valor:"teste"})),...banco]},
        canal:{enviar:async()=> "w"}},
      modelos:{modeloRouter:"r",modeloInstitucional:"i",modeloTriagem:"t"},
      memoria:{historico:async()=>[],registrarTurno:async()=>{},resetar:async()=>{}},
      http:{chamar:async(url)=>{
        if (url.includes("/mensagens-recebidas/atendimento?")) return {atendimentoId:"at1",leadId:"lead-fixture",ativo:true,status:"EM_IA"};
        if (url.endsWith("/automation-config")) return {parametros:[{chave:"transferencia.por_lista",valor:"false"},...crm]};
        if (url.includes("/atendentes/disponiveis")) return [ana];
        if (url.endsWith("/faq/ativas") || url.endsWith("/mensagens-sistema")) return [];
        if (url.endsWith("/envios-automacao/reservas")) return {atendimentoId:"at1",novaReserva:true,chave:"conversa:t"};
        if (url.endsWith("/mensagens-enviadas")) return {};
        throw new Error("ROTA_INESPERADA " + url);
      }},
    });
    assert.equal(await turno("t",entrada),"ENVIADO_E_REGISTRADO");
    return sistemas[0]!;
  };
  const sobrescrito = await capturar([{chave:"ia.perfil.nome",valor:"Do CRM"},{chave:"ia.perfil.tom",valor:"Próximo"}]);
  assert.match(sobrescrito,/Nome da assistente: Do CRM/);
  assert.match(sobrescrito,/Tom de voz: Próximo/);
  assert.doesNotMatch(sobrescrito,/Do banco|Formal/);
  const vazio = await capturar([{chave:"ia.perfil.nome",valor:""},{chave:"ia.perfil.tom",valor:"  "}]);
  assert.match(vazio,/Nome da assistente: Do banco/);
  assert.match(vazio,/Tom de voz: Formal/);
  const ausente = await capturar([]);
  assert.match(ausente,/Nome da assistente: Do banco/);
  const invalido = await capturar([{chave:"ia.perfil.tom",valor:"Sarcastico"},{chave:"ia.perfil.nome",valor:"x".repeat(101)}]);
  assert.match(invalido,/Nome da assistente: Do banco/);
  assert.match(invalido,/Tom de voz: Formal/);
});

test("fila de espera continua valendo no caminho nao obrigatorio", async () => {
  const f = fixture({soDisponiveis:"false",politica:"NAO_OBRIGATORIO",fila:true,equipe:[{...bia,disponivel:false}]});
  await f.mostrarLista();
  assert.equal(await f.processar("c",f.clique(f.idDe("Bia")),f.registrar),"TRANSFERENCIA_FILA_ACEITA");
  assert.equal(f.filaChamadas.length,1);
  assert.ok(f.decisoes.includes("TRANSFERENCIA_FILA_ACEITA"));
});
