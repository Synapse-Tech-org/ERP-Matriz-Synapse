import test from "node:test";
import assert from "node:assert/strict";
import { ConteudoAgenteCrm } from "../src/conversa/crm/conteudo-agente.js";
import { prepararMensagemSistema } from "../src/conversa/mensagens-sistema.js";
import { criarAtendimentoCrm } from "../src/conversa/agente/atendimento-crm.js";

const base = "https://filho.invalid";
function simular(resposta: unknown) {
  return new ConteudoAgenteCrm({ chamar: async () => resposta }, base, "teste");
}

test("turno usa FAQ do filho para responder e entrega pelo contrato do canal", async () => {
  const faq = [{ pergunta: "Quando?", resposta: "Amanha" }];
  const atendimento = criarAtendimentoCrm({ AUTOMACAO_CRM_URL: base, SYNAPSE_TOKEN_INTERNO: "teste" }, {
    chamar: async url => {
      switch (url) {
        case base + "/internal/v1/faq/ativas": return faq;
        case base + "/internal/v1/automation-config": return { parametros: [{ chave: "transferencia.por_lista", valor: "false" }] };
        case base + "/internal/v1/atendentes/disponiveis": return [];
        default: throw new Error("rota inesperada");
      }
    },
  }, {
    prompts: { listarPrompts: async () => [] },
    modelo: { responderComBanco: async (_repositorio, _modelos, _texto, _historico, contexto) => {
      assert.deepEqual(contexto.faq, faq);
      return { intencao: "DUVIDA_INSTITUCIONAL", texto: "Amanha" };
    } },
    canal: { enviar: async (destino, texto) => {
      assert.equal(destino, "numero-teste");
      assert.equal(texto, "Amanha");
      return "aceite-teste";
    } },
  });
  const resultado = await atendimento.responder({ modeloRouter: "r", modeloTriagem: "t", modeloInstitucional: "i" },
    { telefone: "numero-teste", mensagem: "Quando?", historico: [], contexto: {}, primeiraMensagem: true, respostasSeguidas: 0 });
  assert.deepEqual(resultado, { intencao: "DUVIDA_INSTITUCIONAL", texto: "Amanha", comprovante: "aceite-teste" });
});

test("le apenas conteudo ativo do CRM do filho com GET autenticado", async () => {
  const chamadas: string[] = [];
  const faq = [{ pergunta: "Quando?", resposta: "Amanha" }];
  const crm = new ConteudoAgenteCrm({ chamar: async (url, headers, corpo) => {
    chamadas.push(url);
    assert.deepEqual(headers, { "X-Synapse-Token": "teste" });
    assert.equal(corpo, undefined);
    return chamadas.length === 1 ? faq : [{ chave: "BOAS_VINDAS", texto: "Oi, {{nome}}! {nome}" }];
  } }, base, "teste");
  assert.deepEqual(await crm.listarAtivas(), faq);
  const msg = await prepararMensagemSistema(crm, "BOAS_VINDAS", { nome: "{{outro}}" });
  assert.equal(msg?.texto, "Oi, {{outro}}! {{outro}}");
  assert.deepEqual(chamadas, [base + "/internal/v1/faq/ativas", base + "/internal/v1/mensagens-sistema"]);
});

test("vazio e chave ausente nao sao falhas nem autorizam mensagem padrao", async () => {
  assert.deepEqual(await simular([]).listarAtivas(), []);
  assert.equal(await prepararMensagemSistema(simular([]), "FERIADO", {}), null);
});

test("falha HTTP, contrato invalido e marcador ausente nao viram texto", async () => {
  for (const status of [401, 503]) {
    const falha = new Error("HTTP_" + status);
    const crm = new ConteudoAgenteCrm({ chamar: async () => { throw falha; } }, base, "teste");
    await assert.rejects(crm.listarAtivas(), falha);
    await assert.rejects(crm.consultar("FERIADO"), falha);
  }
  await assert.rejects(simular({ itens: [] }).listarAtivas(), /CONTRATO_INVALIDO/);
  await assert.rejects(simular([{ pergunta: "Quando?" }]).listarAtivas(), /TEXTO_INVALIDO/);
  const item = { chave: "BOAS_VINDAS", texto: "Oi, {{nome}}" };
  await assert.rejects(simular([item, item]).consultar(item.chave), /DUPLICADA/);
  await assert.rejects(prepararMensagemSistema(simular([item]), item.chave, {}), /VARIAVEL_AUSENTE:nome/);
});
