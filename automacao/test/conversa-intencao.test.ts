import assert from "node:assert/strict";
import test from "node:test";
import { lerIntencao, promptComContratoDeIntencao } from "../src/conversa/agente/intencao.js";

test("preserva os criterios do painel e explicita os dois rotulos do n8n publicado", () => {
  const prompt = promptComContratoDeIntencao("Criterios do cliente");
  assert.ok(prompt.startsWith("Criterios do cliente\n"));
  assert.match(prompt, /DUVIDA_INSTITUCIONAL ou TRIAGEM_OU_TRANSFERENCIA/);
});

test("aceita rotulo isolado ou classificacao JSON inequivoca", () => {
  assert.equal(lerIntencao(" duvida_institucional\n"), "DUVIDA_INSTITUCIONAL");
  assert.equal(lerIntencao('{"intencao":"TRIAGEM_OU_TRANSFERENCIA"}'), "TRIAGEM_OU_TRANSFERENCIA");
  assert.equal(lerIntencao('{"DUVIDA_INSTITUCIONAL":true,"TRIAGEM_OU_TRANSFERENCIA":false}'), "DUVIDA_INSTITUCIONAL");
  assert.equal(lerIntencao('{"DUVIDA_INSTITUCIONAL":false,"TRIAGEM_OU_TRANSFERENCIA":false}'), "OUTRO");
});

test("nao infere intencao de prosa, JSON ambiguo ou categoria desconhecida", () => {
  for (const valor of [
    null, "TRIAGEM_OU_TRANSFERENCIA parece a melhor opcao", '{"intencao":"INEXISTENTE"}',
    '{"DUVIDA_INSTITUCIONAL":true,"TRIAGEM_OU_TRANSFERENCIA":true}',
  ]) assert.throws(() => lerIntencao(valor), /INTENCAO_NAO_RECONHECIDA/);
});
