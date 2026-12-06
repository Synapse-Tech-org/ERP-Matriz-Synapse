import assert from "node:assert/strict";
import { Pool } from "pg";

export async function verificarFunil({ FonteFunilPostgres, ControleFunilPostgres, crm, tecnico, prepararCrm }) {
  const id = n => "0f000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const lead = id(1), outroLead = id(2), atendimento = id(3), historico = id(4), outroAtendimento = id(5);
  await prepararCrm("CREATE TABLE public.lead(id uuid PRIMARY KEY,etapa_atendimento_id uuid);"
    + "CREATE TABLE public.atendimento(id uuid PRIMARY KEY,lead_id uuid REFERENCES lead(id),status text);"
    + "CREATE TABLE public.mensagem(id uuid PRIMARY KEY,atendimento_id uuid REFERENCES atendimento(id),"
    + "remetente_tipo text,tipo text,conteudo text,enviado_em timestamptz);");
  await crm.query("INSERT INTO public.lead VALUES($1,NULL),($2,NULL)", [lead, outroLead]);
  await crm.query("INSERT INTO public.atendimento VALUES ($1,$2,'EM_IA'),($3,$2,'FINALIZADO'),($4,$5,'EM_IA')",
    [atendimento, lead, historico, outroAtendimento, outroLead]);
  async function mensagem(numero, destino, remetente, texto, idade) {
    await crm.query("INSERT INTO public.mensagem VALUES($1,$2,$3,'TEXTO',$4,now()-make_interval(mins => $5))",
      [id(numero), destino, remetente, texto, idade]);
  }
  await mensagem(6, historico, "ATENDENTE", "historico-do-mesmo-lead", 60);
  await mensagem(7, atendimento, "LEAD", "entrada", 15);
  await mensagem(8, atendimento, "IA", "resposta", 10);
  await mensagem(9, outroAtendimento, "LEAD", "ultimo-do-outro-lead", 11);
  const fonte = new FonteFunilPostgres({ connect: () => crm.connect() });
  const pagina = await fonte.pagina(null, 5, 50);
  assert.equal(pagina.length, 1);
  const [candidato] = pagina;
  assert.equal(candidato.entradaId, id(7));
  assert.equal(candidato.ultimaIaId, id(8));
  assert.equal((await fonte.pagina(atendimento, 5, 50)).length, 0);
  const contexto = await fonte.contexto(candidato, 5);
  assert.deepEqual(contexto.map(m => m.conteudo), ["historico-do-mesmo-lead", "entrada", "resposta"]);
  assert.equal(contexto[0].tipo, "TEXTO");
  assert.equal(await fonte.contexto(candidato, 11), null, "inatividade ainda nao atingida");

  const c = await tecnico.connect();
  try {
    const controle = new ControleFunilPostgres(c);
    assert.equal(await controle.reservar(candidato), true);
    assert.equal(await controle.reservar(candidato), false);
    await controle.decidir(candidato, id(10), "snapshot");
    await controle.contarTentativa(candidato);
    assert.deepEqual(await controle.ler(candidato),
      { estado: "DECIDIDO", etapaId: id(10), contextoHash: "snapshot", tentativasCrm: 1 });
    await controle.terminar(candidato, "ETAPA_ATUALIZADA_NO_CRM");
    assert.equal((await controle.ler(candidato)).estado, "TERMINADO");
  } finally { c.release(); }

  await crm.query("UPDATE public.lead SET etapa_atendimento_id=$2 WHERE id=$1", [lead, id(10)]);
  assert.equal(await fonte.contexto(candidato, 5), null, "etapa mudou enquanto o modelo pensava");
  await crm.query("UPDATE public.lead SET etapa_atendimento_id=NULL WHERE id=$1", [lead]);
  await crm.query("INSERT INTO public.atendimento VALUES($1,$2,'EM_ATENDIMENTO')", [id(11), lead]);
  assert.equal(await fonte.contexto(candidato, 5), null, "humano assumiu");
  await crm.query("UPDATE public.atendimento SET status='FINALIZADO' WHERE id=$1", [id(11)]);
  await mensagem(12, atendimento, "LEAD", "novo ciclo", 7);
  await mensagem(13, atendimento, "IA", "nova resposta", 6);
  assert.equal(await fonte.contexto(candidato, 5), null, "mudou a conversa");
  const [novo] = await fonte.pagina(null, 5, 50);
  assert.equal(novo.entradaId, id(12));
}

if (process.env.AUTOMACAO_TESTE_ISOLADO === "true") {
  const { FonteFunilPostgres } = await import("../dist/src/funil/fonte-postgres.js");
  const { ControleFunilPostgres } = await import("../dist/src/funil/controle-postgres.js");
  const crm = new Pool({ host: "127.0.0.1", database: "funil_fixture", user: "postgres", password: "senha_admin_de_teste" });
  const tecnico = new Pool({ host: "127.0.0.1", database: "automacao_fixture", user: "automacao_fixture_app", password: "senha_destino_de_teste" });
  try {
    await verificarFunil({ FonteFunilPostgres, ControleFunilPostgres, crm, tecnico, prepararCrm: sql => crm.query(sql) });
    console.log("OK: contexto EV-17, mudanca de etapa, atendimento humano, nova entrada e reserva unica");
  } finally { await Promise.all([crm.end(), tecnico.end()]); }
}
