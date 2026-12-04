import assert from "node:assert/strict";
import test from "node:test";
import { saudacaoInicial } from "../src/conversa/agente/saudacao.js";

test("saudacao usa as faixas do n8n no horario local, inclusive antes das cinco", () => {
  for (const [hora,texto] of [
    ["04:59","Boa noite"],["05:00","Bom dia"],["11:59","Bom dia"],
    ["12:00","Boa tarde"],["17:59","Boa tarde"],["18:00","Boa noite"],
  ]) assert.equal(saudacaoInicial(new Date("2026-12-04T" + hora + ":00-03:00"),"America/Sao_Paulo",[]),texto);
});

test("CRM so liga ou desliga, sem alterar as faixas do EV-01", () => {
  const agora = new Date("2026-12-04T13:00:00Z");
  const fuso = "America/Sao_Paulo";
  assert.equal(saudacaoInicial(agora,fuso,[{chave:"ia.saudacao.habilitada",valor:"true"},
    {chave:"ia.saudacao.faixas",valor:"ignorado"}]),"Bom dia");
  assert.equal(saudacaoInicial(agora,fuso,[{chave:"ia.saudacao.habilitada",valor:"false"}]),undefined);
});
