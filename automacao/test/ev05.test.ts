import test from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import { randomUUID } from "node:crypto";
import { FalhaIntegracao, type TransporteJson } from "../src/followup/http.js";
import { ModeloEv05 } from "../src/ev05/modelo.js";
import { ProcessarEv05 } from "../src/ev05/processar.js";
import { registrarEv05 } from "../src/ev05/runtime.js";

const p = { solicitacaoId: randomUUID(), atendimentoId: randomUUID(), leadId: randomUUID() };
const corte = "2026-11-15T12:10:01.123456Z";

test("EV05: exige token, UUID e aceita somente uma reserva por pedido", async () => {
  const app = Fastify();
  const pedidos = new Set<string>();
  registrarEv05(app, "segredo", "CRM-Synapse-RES", () => ({
    async aceitar(pedido) {
      assert.deepEqual(pedido, p);
      if (pedidos.has(pedido.solicitacaoId)) return 200;
      pedidos.add(pedido.solicitacaoId);
      return 202;
    },
  }));
  const enviar = (token: string, id: string = p.solicitacaoId) => app.inject({ method: "POST",
    url: "/internal/v1/ev05/resumo", headers: { "crm-synapse-res": token, "idempotency-key": id },
    payload: { atendimentoId: p.atendimentoId, leadId: p.leadId } });
  try {
    assert.equal((await enviar("errado")).statusCode,401);
    assert.equal((await enviar("segredo","x")).statusCode,400);
    assert.equal((await enviar("segredo")).statusCode,202);
    assert.equal((await enviar("segredo")).statusCode,200);
  } finally { await app.close(); }
});

function ambiente() {
  const config = { resumo:{habilitado:true,intervaloHoras:24}, preenchimentoAutomatico:{habilitado:true,intervaloHoras:24},
    parametros: [{ chave: "resumo.limite_diario", valor: "3" }] };
  const anterior = {leadId:p.leadId, existe:false, atualizadoEm:null as string | null};
  let reservas = 0;
  const ctx = { ...p, contextoAte:corte, conteudoSuficiente:true, mensagens:[{remetente:"Lead",conteudo:"Olá"}] };
  const falas = [{type:"human",content:"Preciso de um orçamento."},{type:"ai",content:"Vou encaminhar seu pedido."}];
  const memoria = { async historico(lead: string, limite: number, atendimento?: string) {
    assert.deepEqual([lead,limite,atendimento],[p.leadId,100,p.atendimentoId]);
    return falas;
  }};
  const ocupado = {preenchido:true};
  const ficha = { leadId:p.leadId, email:ocupado, empresa:ocupado, cpf:ocupado, localizacao:{preenchido:false},
    ultimaAvaliacaoEm:null as string | null };
  const chamadas: { url:string; headers:Record<string,string>; corpo:any }[] = [];
  const http: TransporteJson = { async chamar(url, headers, corpo) {
    chamadas.push({url, headers, corpo});
    if (url.endsWith("/resumo-status")) return {...p,status:"PROCESSANDO"};
    if (url.endsWith("/automation-config")) return config;
    if (url.endsWith("/contexto")) return ctx;
    if (url.endsWith("/preenchimento")) return ficha;
    if (url.endsWith("/resumo")) return corpo === undefined ? anterior : {leadId:p.leadId,aplicado:true};
    if (url === "https://api.openai.com/v1/responses") return {status:"completed",output:[
      {type:"message",role:"assistant",content:[{type:"output_text",text:JSON.stringify({
        resumo:"Resumo",localizacao:"Brasília",cpf:"ignorar"})}]}]};
    throw new Error("rota inesperada");
  }};
  const fluxo = new ProcessarEv05(http,"http://crm","interno",new ModeloEv05(http,"key","modelo"));
  const executar = (disponivel = true) => fluxo.executar(p,"instrução editável",async limite => {
    reservas++;
    return disponivel && limite === 3;
  }, memoria);
  const modelo = () => chamadas.filter(c => c.url.endsWith("/responses"));
  return {config,ctx,ficha,chamadas,executar,modelo,http,anterior,falas,reservas: () => reservas};
}

test("EV05: uma Responses, apenas campos vazios, mesmo corte e chaves distintas", async () => {
  const a = ambiente();
  a.ctx.conteudoSuficiente = false;
  assert.deepEqual(await a.executar(),["MEMORIA_LEAD_LIDA","ANALISE_REALIZADA","RESUMO_SALVO","FICHA_AVALIADA"]);
  assert.equal(a.modelo().length,1);
  assert.equal(a.chamadas.filter(c => c.url.includes("automation-config")).length,1);
  assert.ok(a.chamadas.some(c => c.url.endsWith("/automation-config")));
  const body = a.modelo()[0]!.corpo;
  assert.equal(body.store,false);
  assert.equal(body.input[0].content,"instrução editável");
  assert.deepEqual(JSON.parse(body.input[1].content).mensagens, [
    {remetente:"Cliente",conteudo:"Preciso de um orçamento."},
    {remetente:"IA",conteudo:"Vou encaminhar seu pedido."},
  ]);
  assert.deepEqual(body.text.format.schema.required,["resumo","localizacao"]);
  const resumo = a.chamadas.at(-2)!;
  assert.equal(resumo.headers["Idempotency-Key"],p.solicitacaoId);
  assert.equal(resumo.corpo.contextoGeradoEm,corte);
  assert.deepEqual(a.chamadas.at(-1)!.corpo,{leadId:p.leadId,localizacao:"Brasília"});
  assert.notEqual(a.chamadas.at(-1)!.headers["Idempotency-Key"],p.solicitacaoId);
  assert.ok(!a.chamadas.some(c => /candidatos|etapa/.test(c.url)));
});

test("EV05: CPF invalido nao impede gravar outro campo", async () => {
  const a = ambiente();
  a.ficha.cpf = {preenchido:false};
  await a.executar();
  assert.deepEqual(a.chamadas.at(-1)!.corpo,{leadId:p.leadId,localizacao:"Brasília",cpf:null});
});

test("EV05: preserva resumo dentro do intervalo mesmo com ficha elegivel e teto cheio", async () => {
  const a = ambiente();
  a.anterior.existe = true;
  a.anterior.atualizadoEm = new Date(Date.now() - 8 * 3600000).toISOString();
  assert.deepEqual(await a.executar(false), ["RESUMO_REAPROVEITADO"]);
  assert.equal(a.reservas(), 0);
  assert.equal(a.modelo().length, 0);
  assert.ok(!a.chamadas.some(c => c.corpo && c.url.endsWith("/resumo")));
  assert.equal(a.chamadas.at(-1)!.corpo.erroCodigo, "RESUMO_REAPROVEITADO");

  a.config.resumo.intervaloHoras = 6;
  assert.ok((await a.executar()).includes("RESUMO_SALVO"));
  assert.equal(a.reservas(), 1);
  assert.equal(a.modelo().length, 1);
});

test("EV05: resumo existente com data invalida nao gasta cota", async () => {
  const a = ambiente();
  a.anterior.existe = true;
  assert.deepEqual(await a.executar(), ["FALHA_LEITURA_RESUMO"]);
  assert.equal(a.reservas(), 0);
  assert.equal(a.modelo().length, 0);
});

test("EV05: ficha em intervalo nao bloqueia resumo manual", async () => {
  const a = ambiente();
  a.ficha.ultimaAvaliacaoEm = new Date().toISOString();
  await a.executar();
  assert.deepEqual(a.modelo()[0]!.corpo.text.format.schema.required,["resumo"]);
  assert.ok(a.chamadas.at(-1)!.url.endsWith("/resumo"));
});

test("EV05: ficha isolada nao declara resumo concluido", async () => {
  const a = ambiente();
  a.config.resumo.habilitado = false;
  assert.ok((await a.executar()).includes("FICHA_AVALIADA"));
  assert.ok(!a.chamadas.some(c=>c.corpo && c.url.endsWith("/resumo")));
  assert.equal(a.chamadas.at(-1)!.corpo.erroCodigo,"RESUMO_DESABILITADO");
});

test("EV05: bloqueios antes do gasto", async () => {
  for (const alterar of [
    (a:ReturnType<typeof ambiente>) => { a.config.parametros = []; },
    (a:ReturnType<typeof ambiente>) => { a.config.parametros[0]!.valor = "0"; },
    (a:ReturnType<typeof ambiente>) => { a.config.parametros[0]!.valor = "1.5"; },
    (a:ReturnType<typeof ambiente>) => { a.config.parametros.push({ chave: "resumo.limite_diario", valor: "3" }); },
    (a:ReturnType<typeof ambiente>) => { a.falas.length = 0; },
    (a:ReturnType<typeof ambiente>) => { a.ctx.leadId = randomUUID(); },
    (a:ReturnType<typeof ambiente>) => { a.config.resumo.habilitado = a.config.preenchimentoAutomatico.habilitado = false; },
  ]) {
    const a = ambiente();
    alterar(a);
    await a.executar();
    assert.equal(a.modelo().length,0);
    assert.equal(a.chamadas.at(-1)!.corpo.status,"FALHOU");
  }
  const a = ambiente();
  assert.deepEqual(await a.executar(false),["MEMORIA_LEAD_LIDA","LIMITE_DIARIO_ATINGIDO"]);
  assert.equal(a.modelo().length,0);
});

test("EV05: 5xx no CRM repete so a escrita com a mesma chave", async () => {
  const a = ambiente(), original = a.http.chamar;
  let tentativas = 0;
  a.http.chamar = async (...args) => {
    const r = await original(...args);
    if (args[2] && args[0].endsWith("/resumo") && !tentativas++) throw new FalhaIntegracao("HTTP_503",503);
    return r;
  };
  assert.ok((await a.executar()).includes("RESUMO_SALVO"));
  assert.equal(a.modelo().length,1);
  assert.deepEqual(a.chamadas.filter(c=>c.corpo && c.url.endsWith("/resumo")).map(c=>c.headers["Idempotency-Key"]),
    [p.solicitacaoId,p.solicitacaoId]);
});
