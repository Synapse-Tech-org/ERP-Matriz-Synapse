import assert from "node:assert/strict";
import test from "node:test";
import { formatoIntencao, lerIntencao } from "../src/conversa/agente/intencao.js";

test("router declara rotulos no schema de saida, nao nas instrucoes", () => {
  assert.equal(formatoIntencao.type,"json_schema");
  assert.equal(formatoIntencao.json_schema.strict,true);
  assert.deepEqual(formatoIntencao.json_schema.schema.properties.intencao.enum,
    ["DUVIDA_INSTITUCIONAL","TRIAGEM_OU_TRANSFERENCIA","OUTRO"]);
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
