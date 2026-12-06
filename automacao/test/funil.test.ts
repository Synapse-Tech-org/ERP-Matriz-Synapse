import assert from "node:assert/strict";
import { test } from "node:test";
import { Pool } from "pg";
import { PgBoss } from "pg-boss";
import { FalhaIntegracao } from "../src/followup/http.js";
import { ProcessarCicloFunil, type CicloFunil, type ControleCiclos } from "../src/funil/ciclo.js";
import type { CandidatoFunil, DecisaoFunil, MensagemFunil } from "../src/funil/contratos.js";
import { ClienteCrmFunil, lerCatalogoFunil, lerPoliticaFunil, SEM_MUDANCA } from "../src/funil/crm.js";
import { ClassificadorJev, corpoJev } from "../src/funil/jev.js";
import { RuntimeFunil } from "../src/funil/runtime.js";

const entrada = "00000000-0000-0000-0000-000000000010";
const lead = "00000000-0000-0000-0000-000000000012";
const destino = "00000000-0000-0000-0000-000000000001";
const catalogo = [{ id: destino, nome: "Proposta", ordem: 1, resultado: "EM_ANDAMENTO", descricao: "Cliente recebeu proposta." }];
const enviadoEm = "2026-12-06T12:00:00.000000Z";
const mensagem: MensagemFunil = { id: entrada, remetenteTipo: "LEAD", tipo: "TEXTO", conteudo: "Recebi a proposta.", enviadoEm };
const candidato: CandidatoFunil = { leadId: lead, atendimentoId: "atendimento", entradaId: entrada, etapaAtualId: null,
  ultimaIaId: "ia1", ultimaIaEm: enviadoEm };

function fixture(decisao: DecisaoFunil = { etapaId: destino }) {
  const estado = new Map<string, CicloFunil>();
  const chamadas = { jev: 0, contexto: 0, chaves: [] as string[] };
  const controle: ControleCiclos = {
    async ler(c) { return estado.get(c.entradaId) ?? null; },
    async reservar(c) {
      if (estado.has(c.entradaId)) return false;
      estado.set(c.entradaId, { estado: "ANALISANDO" });
      return true;
    },
    async liberar(c) { estado.delete(c.entradaId); },
    async decidir(c, etapaId, contextoHash) {
      estado.set(c.entradaId, { estado: "DECIDIDO", etapaId, contextoHash, tentativasCrm: 0 });
    },
    async contarTentativa(c) {
      const ciclo = estado.get(c.entradaId);
      if (ciclo?.estado === "DECIDIDO") ciclo.tentativasCrm++;
    },
    async terminar(c) { estado.set(c.entradaId, { estado: "TERMINADO" }); },
  };
  const ajuste = { contextoMudou: false, falhaCrm: false };
  const ciclo = new ProcessarCicloFunil({
    async pagina() { return [candidato]; },
    async contexto() {
      chamadas.contexto++;
      return [ajuste.contextoMudou && chamadas.contexto > 1 ? { ...mensagem, id: "outra" } : mensagem];
    },
  }, controle, {
    async politica() { return { habilitada: true, inatividadeMinutos: 5 }; },
    async catalogo() { return catalogo; },
    async gravarEtapa(leadId, etapaId, chave) {
      assert.equal(leadId, lead);
      assert.equal(etapaId, destino);
      chamadas.chaves.push(chave);
      if (ajuste.falhaCrm && chamadas.chaves.length === 1) throw new FalhaIntegracao("HTTP_503", 503);
      return true;
    },
  }, { async classificar() { chamadas.jev++; return decisao; } });
  return { ciclo, chamadas, ajuste };
}

test("EV-17 nao repete ciclo quando so a IA fala e classifica apos nova entrada", async () => {
  const { ciclo, chamadas } = fixture();
  assert.equal(await ciclo.executar(candidato, catalogo, 5), "ETAPA_ATUALIZADA_NO_CRM");
  assert.equal(await ciclo.executar({ ...candidato, ultimaIaId: "ia2" }, catalogo, 5), "CICLO_JA_PROCESSADO");
  assert.equal(chamadas.jev, 1);
  assert.equal(await ciclo.executar({ ...candidato, entradaId: "nova", ultimaIaId: "ia3" }, catalogo, 5),
    "ETAPA_ATUALIZADA_NO_CRM");
  assert.equal(chamadas.jev, 2);
  assert.equal(new Set(chamadas.chaves).size, 2);
});

test("EV-17 nao grava se a conferencia apos a JEV identificar historico diferente", async () => {
  const { ciclo, chamadas, ajuste } = fixture();
  ajuste.contextoMudou = true;
  assert.equal(await ciclo.executar(candidato, catalogo, 5), "CONTEXTO_MUDOU");
  assert.equal(chamadas.jev, 1);
  assert.equal(chamadas.chaves.length, 0);
});

test("EV-17 repete somente o POST na falha do CRM e preserva idempotencia", async () => {
  const { ciclo, chamadas, ajuste } = fixture();
  ajuste.falhaCrm = true;
  assert.equal(await ciclo.executar(candidato, catalogo, 5), "CRM_HTTP_503");
  assert.equal(await ciclo.executar(candidato, catalogo, 5), "ETAPA_ATUALIZADA_NO_CRM");
  assert.equal(chamadas.jev, 1);
  assert.equal(chamadas.chaves.length, 2);
  assert.equal(chamadas.chaves[0], chamadas.chaves[1]);
});

test("EV-17 nao grava etapa repetida, invalida, ambigua ou sem evidencia", async () => {
  for (const [decisao, etapaAtualId, codigo] of [
    [{ etapaId: destino }, destino, "ETAPA_JA_ATUAL"],
    [{ etapaId: "invalida" }, null, "ETAPA_INVALIDA"],
    ["SEM_EVIDENCIA", null, "SEM_EVIDENCIA"],
    ["ESCOLHA_AMBIGUA", null, "ESCOLHA_AMBIGUA"],
  ] as const) {
    const { ciclo, chamadas } = fixture(decisao);
    assert.equal(await ciclo.executar({ ...candidato, etapaAtualId }, catalogo, 5), codigo);
    assert.equal(chamadas.chaves.length, 0);
  }
});

test("configuracao vem do CRM e a descricao acompanha a etapa no catalogo", () => {
  assert.equal(lerPoliticaFunil({ parametros: [] }).habilitada, false);
  const config = lerPoliticaFunil({ parametros: [
    { chave: "funil.classificacao.habilitada", valor: "true" },
    { chave: "funil.classificacao.inatividade_minutos", valor: "13" },
  ] });
  assert.equal(config.habilitada, true);
  assert.equal(config.inatividadeMinutos, 13);
  const [primeira] = lerCatalogoFunil([{ ...catalogo[0], nome: "Negociacao", descricao: " Novo criterio. " }]);
  assert.deepEqual(primeira, { ...catalogo[0], nome: "Negociacao", descricao: "Novo criterio." });
  assert.equal(lerCatalogoFunil([{ ...catalogo[0], descricao: null }])[0]?.descricao, undefined);
  assert.throws(() => lerCatalogoFunil([...catalogo, { ...catalogo[0], nome: "PROPOSTA" }]), /AMBIGUO/);
});

test("a mesma fila le o toggle do CRM a cada rodada e so exige JEV quando ele esta ligado", async t => {
  let rodar: (() => Promise<void>) | undefined;
  t.mock.method(PgBoss.prototype, "start", async () => {});
  t.mock.method(PgBoss.prototype, "stop", async () => {});
  t.mock.method(PgBoss.prototype, "createQueue", async () => {});
  t.mock.method(PgBoss.prototype, "schedule", async () => {});
  t.mock.method(PgBoss.prototype, "work",
    async (_fila: string, _opcoes: unknown, worker: (jobs: { createdOn: Date }[]) => Promise<void>) => {
      rodar = () => worker([{ createdOn: new Date() }]);
    });
  const registros: unknown[][] = [];
  t.mock.method(Pool.prototype, "connect", async () => ({
    async query(sql: string, parametros: unknown[]) {
      if (sql.startsWith("SELECT pg_try_advisory_lock")) return { rows: [{ ok: true }] };
      if (sql.includes("SET status=$2")) registros.push(parametros.slice(1));
      return { rows: [] };
    },
    release() {},
  }));
  let valor = "false";
  t.mock.method(globalThis, "fetch", async (url: string) => {
    assert.equal(url, "http://crm/internal/v1/automation-config");
    return Response.json({ parametros: [{ chave: "funil.classificacao.habilitada", valor }] });
  });
  const runtime = new RuntimeFunil({
    host: "127.0.0.1", port: 5432, database: "teste", user: "teste", password: "teste", schema: "public", max: 3,
  }, { AUTOMACAO_CRM_URL: "http://crm", SYNAPSE_TOKEN_INTERNO: "teste" }, () => {});
  try {
    await runtime.iniciar();
    assert.ok(rodar);
    await rodar();
    assert.deepEqual(registros, []);
    valor = "true";
    await rodar();
    assert.deepEqual(registros, [["error", '{"CONFIG_FUNIL_JEV_API_KEY_AUSENTE":1}']]);
    valor = "false";
    await rodar();
    assert.equal(registros.length, 1);
  } finally {
    await runtime.fechar();
  }
});

test("JEV recebe Choice com descricoes do CRM sem identificadores e respeita o limite", async () => {
  const corpo = corpoJev(null, catalogo, [{ ...mensagem, conteudo: "a".repeat(20000) + "final" }], 4000);
  assert.ok(corpo);
  const serializado = JSON.stringify(corpo);
  assert.ok(serializado.length <= 4000);
  assert.ok(serializado.includes("final"));
  assert.ok(!serializado.includes(entrada));
  assert.ok(!serializado.includes(destino));
  const ia = new ClassificadorJev("fixture", {
    async chamar(url, headers, corpo) {
      assert.equal(url, "https://api.typesafe.ai/v1/systemone");
      assert.equal(headers.Authorization, "Bearer fixture");
      assert.deepEqual(corpo, corpoJev(null, catalogo, [mensagem], 18000));
      assert.ok(JSON.stringify(corpo).includes("Cliente recebeu proposta."));
      return { model: "jev-latest", answers: { etapa: {
        type: "choice", choice: "Proposta", confidence: 0.8, probabilities: { Proposta: 0.8, [SEM_MUDANCA]: 0.2 },
      } } };
    },
  });
  assert.deepEqual(await ia.classificar(null, catalogo, [mensagem]), { etapaId: destino });
});

test("JEV rejeita etapa inventada e ignora empate de probabilidades", async () => {
  for (const choice of ["Inventada", "Proposta"]) {
    const ia = new ClassificadorJev("fixture", { async chamar() {
      return { model: "jev-latest", answers: { etapa: {
        type: "choice", choice, confidence: 0.5, probabilities: { Proposta: 0.5, [SEM_MUDANCA]: 0.5 },
      } } };
    } });
    if (choice === "Inventada") await assert.rejects(ia.classificar(null, catalogo, [mensagem]), /RESPOSTA_JEV_INVALIDA/);
    else assert.equal(await ia.classificar(null, catalogo, [mensagem]), "ESCOLHA_AMBIGUA");
  }
});

test("CRM recebe o POST existente, sem precondicao nova no contrato", async () => {
  const crm = new ClienteCrmFunil("http://crm", "fixture", { async chamar(url, headers, corpo) {
    assert.equal(url, "http://crm/internal/v1/leads/" + lead + "/etapa");
    assert.deepEqual(headers, { "X-Synapse-Token": "fixture", "Idempotency-Key": "ev17-fixture" });
    assert.deepEqual(corpo, { etapaId: destino });
    return { leadId: lead, etapaId: destino, alterado: true };
  } });
  assert.equal(await crm.gravarEtapa(lead, destino, "ev17-fixture"), true);
});
