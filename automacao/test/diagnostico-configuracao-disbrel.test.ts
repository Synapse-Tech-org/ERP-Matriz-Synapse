import assert from "node:assert/strict";
import test from "node:test";
import { criarAplicacao } from "../src/app.js";
import { carregarConfiguracao } from "../src/config.js";
import { chavesPrompt } from "../src/conversa/agente/prompts.js";
import { ClienteCrmFunil } from "../src/funil/crm.js";
import { emitirTokenConsulta, emitirTokenConsultaConfiguracaoDisbrel } from "../src/operacao/token-consulta.js";

const segredo = "segredo-ficticio-com-mais-de-32-caracteres";
const base = "/painel/diagnostico/v1";
const headers = (token: string) => ({authorization:"Bearer " + token});

test("estrutura e prompt aplicado da execucao exigem escopo de configuracao e saem expurgados", async t => {
  const id = "ia_11111111-1111-1111-1111-111111111111";
  const app = criarAplicacao(carregarConfiguracao({}), {token:segredo,repositorio:{
    estado:()=> "PRONTO", async preparar(){},async fechar(){},
    async resumo(){return {total:0,sucesso:0,falhas:0,emExecucao:0};},
    async listar(){return {itens:[],total:0,pagina:0,tamanho:20};},
    async detalhar(){return {id,fluxoId:"conversa-agente",fluxoNome:"Conversa IA",modo:"webhook",status:"success",
      iniciadoEm:null,finalizadoEm:null,etapas:[],detalhesDisponiveis:true,
      diagnosticoTurno:[{fase:"MODELO_PEDIDO",desdeInicioMs:1,caminho:"OPENAI_TRIAGEM",medidas:{},pedido:{
        endpoint:"/v1/chat/completions",modelo:"gpt-6-luna",instrucoes:"Pergunta unica. CPF 529.982.247-25",
        ferramentas:["transferir_atendimento"],mensagens:[{papel:"user",origem:"mensagem_atual",caracteres:40}],
      }}]};},
  }}, {tenant:"disbrel",cookieSeguro:true});
  t.after(()=>app.close());
  const rota = base+"/execucoes/"+id;
  const leitura = emitirTokenConsulta(segredo);
  const config = emitirTokenConsultaConfiguracaoDisbrel(segredo);
  assert.equal((await app.inject({url:rota+"/pedido-modelo",headers:headers(leitura)})).statusCode,401);
  const geral = await app.inject({url:rota,headers:headers(leitura)});
  assert.equal(geral.statusCode,200);
  assert.ok(!geral.body.includes("Pergunta unica"));
  assert.match(geral.body,/mensagem_atual/);
  const dado = await app.inject({url:rota+"/pedido-modelo",headers:headers(config)});
  assert.equal(dado.statusCode,200);
  assert.match(dado.json().itens[0].instrucoes,/Pergunta unica/);
  assert.doesNotMatch(dado.body,/529\.982/);
});

test("Disbrel consulta a configuracao salva e o catalogo CRM com escopo proprio", async t => {
  const token = emitirTokenConsultaConfiguracaoDisbrel(segredo);
  let leiturasCrm = 0;
  const funil = new ClienteCrmFunil("http://crm", "fixture-interno", {async chamar(url,cabecalhos,corpo) {
    leiturasCrm++;
    assert.equal(url,"http://crm/internal/v1/etapas");
    assert.deepEqual(cabecalhos,{"X-Synapse-Token":"fixture-interno"});
    assert.equal(corpo,undefined);
    return [{id:"1330031b-719a-4f26-a364-6e96a246ae60",nome:"Qualificacao",ordem:2,resultado:"EM_ANDAMENTO",
      descricao:"Identificar a necessidade",campoInterno:"NAO_EXIBIR"},
    {id:"8db155a2-20ee-4bdc-8ef2-cf609095abf1",nome:"Entrada",ordem:1,resultado:"EM_ANDAMENTO"}];
  }});
  const app = criarAplicacao(carregarConfiguracao({}), {token:segredo}, {
    tenant:"disbrel",cookieSeguro:true,funilDiagnostico:funil,
    prompts:{async listarPrompts() { return [{chave:chavesPrompt.global,valor:"Atendimento consultivo"},
      {chave:"ia.perfil.tom",valor:"Equilibrado"},{chave:"segredo.outra.chave",valor:"NAO_EXIBIR"}]; },
    async salvarPrompt() { assert.fail("diagnostico nao escreve prompts"); }},
  });
  t.after(() => app.close());
  for (const rota of ["/prompts","/etapas"]) {
    assert.equal((await app.inject(base + rota)).statusCode,401);
    for (const outro of [segredo, emitirTokenConsulta(segredo),
      emitirTokenConsultaConfiguracaoDisbrel(segredo + "-outra-instancia"),
      emitirTokenConsultaConfiguracaoDisbrel(segredo,60,100)]) {
      assert.equal((await app.inject({url:base + rota,headers:headers(outro)})).statusCode,401);
    }
    for (const method of ["POST","PUT","DELETE"] as const)
      assert.equal((await app.inject({method,url:base + rota,headers:headers(token)})).statusCode,404);
  }
  assert.equal(leiturasCrm,0);
  assert.equal((await app.inject({url:base + "/execucoes",headers:headers(token)})).statusCode,401);
  const prompts = await app.inject({url:base + "/prompts",headers:headers(token)});
  assert.equal(prompts.statusCode,200);
  assert.equal(prompts.headers["cache-control"],"no-store");
  const itens = new Map(prompts.json().itens.map((p: {chave:string;valor:string}) => [p.chave,p.valor]));
  assert.equal(itens.get(chavesPrompt.global),"Atendimento consultivo");
  assert.equal(itens.get(chavesPrompt.triagem),"");
  assert.equal(itens.get("ia.perfil.tom"),"Equilibrado");
  assert.ok(!prompts.body.includes("NAO_EXIBIR"));
  const etapas = await app.inject({url:base + "/etapas",headers:headers(token)});
  assert.equal(etapas.statusCode,200);
  assert.equal(etapas.headers["cache-control"],"no-store");
  assert.deepEqual(etapas.json(),{itens:[{nome:"Entrada",ordem:1,resultado:"EM_ANDAMENTO",descricao:null},
    {nome:"Qualificacao",ordem:2,resultado:"EM_ANDAMENTO",descricao:"Identificar a necessidade"}]});
  assert.equal(leiturasCrm,1);
});

test("diagnostico de configuracao nao existe para outros tenants", async t => {
  const app = criarAplicacao(carregarConfiguracao({}), {token:segredo}, {tenant:"femina",cookieSeguro:true,
    prompts:{async listarPrompts() { assert.fail("nao consultar prompts de outros tenants"); },async salvarPrompt() {}},
    funilDiagnostico:{async catalogo() { assert.fail("nao consultar etapas de outros tenants"); }},
  });
  t.after(() => app.close());
  const token = emitirTokenConsultaConfiguracaoDisbrel(segredo);
  for (const rota of ["/prompts","/etapas"])
    assert.equal((await app.inject({url:base + rota,headers:headers(token)})).statusCode,404);
});

test("diagnostico de configuracao oculta detalhes de falhas e fonte ausente", async t => {
  const app = criarAplicacao(carregarConfiguracao({}), {token:segredo}, {tenant:"disbrel",cookieSeguro:true,
    funilDiagnostico:{async catalogo() { throw new Error("info interna que nao deve aparecer"); }},
  });
  t.after(() => app.close());
  const token = emitirTokenConsultaConfiguracaoDisbrel(segredo);
  for (const [rota,codigo] of [["/prompts","PROMPTS_INDISPONIVEIS"],["/etapas","CATALOGO_ETAPAS_INDISPONIVEL"]]) {
    const resposta = await app.inject({url:base + rota,headers:headers(token)});
    assert.equal(resposta.statusCode,503);
    assert.deepEqual(resposta.json(),{codigo});
  }
});
