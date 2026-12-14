import assert from 'node:assert/strict';
import {readdir} from 'node:fs/promises';
import {Pool} from 'pg';
import {aplicarMigracoes} from '../dist/src/operacao/migracoes.js';
import {RepositorioExecucoesPostgres} from '../dist/src/operacao/postgres.js';
import {chavesRegrasPrompt} from '../dist/src/conversa/agente/regras-prompt.js';
import {RuntimeEv05} from '../dist/src/ev05/runtime.js';
import {verificarAuxiliares} from './auxiliares-integracao.mjs';

// Este teste e chamado somente dentro do container isolado de banco-integracao.sh.
// Nunca carrega .env nem credenciais da homologacao/producao.
if (process.env.AUTOMACAO_TESTE_ISOLADO !== 'true') throw new Error('EXECUTAR_PELO_TESTE_DOCKER_ISOLADO');
const config = {host:'127.0.0.1', port:5432, database:'automacao_fixture',
  user:'automacao_fixture_app', password:'senha_destino_de_teste', max:1, schema:'public'};
const pool = new Pool({...config,connectionTimeoutMillis:3000});
const repositorio = new RepositorioExecucoesPostgres(config);
try {
  await aplicarMigracoes(pool);
  const arquivos = await readdir(new URL('../banco/migrations/', import.meta.url));
  const esperadas = arquivos.flatMap(arquivo => {
    const match = /^V(\d+)__[a-z0-9_]+\.sql$/.exec(arquivo);
    return match ? [{versao:Number(match[1]),arquivo}] : [];
  }).sort((a,b) => a.versao - b.versao);
  const historico = await pool.query('SELECT versao, arquivo FROM automacao_infra.migracao ORDER BY versao');
  assert.deepEqual(historico.rows, esperadas);
  assert.equal((await pool.query('SELECT chave FROM automacao_infra.prompt_conversa WHERE valor IS NULL')).rowCount, 6);
  const regra = chavesRegrasPrompt.confirmarTransferencia;
  await repositorio.salvarPrompt(regra,'','admin-fixture');
  await aplicarMigracoes(pool);
  const desativada = await pool.query('SELECT valor,atualizado_por FROM automacao_infra.prompt_conversa WHERE chave=$1',[regra]);
  assert.deepEqual(desativada.rows,[{valor:null,atualizado_por:'admin-fixture'}]);
  assert.equal((await repositorio.listarPrompts()).find(item => item.chave === regra)?.valor,'');
  const colunas = await pool.query("SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema='public' AND table_name='faq' ORDER BY ordinal_position");
  assert.deepEqual(colunas.rows, [
    {column_name:'id',data_type:'integer',is_nullable:'NO'},
    {column_name:'nome',data_type:'text',is_nullable:'NO'},
    {column_name:'pergunta',data_type:'text',is_nullable:'NO'},
    {column_name:'resposta',data_type:'text',is_nullable:'NO'},
  ]);
  assert.equal(Number((await pool.query('SELECT count(*) AS total FROM public.faq')).rows[0].total), 0);
  await pool.query('INSERT INTO public.faq (nome, pergunta, resposta) VALUES ($1,$2,$3)', ['fixture','Pergunta de teste','Resposta de teste']);
  await aplicarMigracoes(pool);
  assert.equal(Number((await pool.query('SELECT count(*) AS total FROM public.faq')).rows[0].total), 1);
  await assert.rejects(pool.query("INSERT INTO public.faq (nome,pergunta,resposta) VALUES ('fixture','outra','outra')"), e => e.code === '23505');
  await assert.rejects(pool.query("INSERT INTO public.faq (nome,pergunta,resposta) VALUES ('sem_pergunta',NULL,'teste')"), e => e.code === '23502');
  const verificarPreservacao = await verificarAuxiliares(pool);
  await aplicarMigracoes(pool);
  await verificarPreservacao();
  console.log('OK: historico de migracoes, auxiliares sem seed, colunas, defaults, unicidade e repeticao preservando dados');
  // Duas replicas e duas solicitacoes, mas somente uma vaga no dia.
  await pool.query(`INSERT INTO public.ev05_solicitacoes_automacao
    (solicitacao_id,lead_id,atendimento_id,execucao_id,estado)
    SELECT gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'teste','TS_PENDENTE'
    FROM generate_series(1,2)`);
  let chamadas = 0;
  const erros = [];
  const fluxo = {async executar(p, prompt, consumir) {
    assert.ok(prompt.length);
    if (!await consumir(1)) return ['LIMITE_DIARIO_ATINGIDO'];
    chamadas++;
    return ['RESUMO_SALVO'];
  }};
  for (let i=0; i<2; i++) {
    const replicas = [1,2].map(() => new RuntimeEv05(config,fluxo,()=>erros.push('erro')));
    await Promise.all(replicas.map(r=>r.fechar()));
  }
  assert.deepEqual(erros,[]);
  assert.equal(chamadas,1);
  assert.equal((await pool.query("SELECT 1 FROM public.ev05_solicitacoes_automacao WHERE estado='TS_ERRO'")).rowCount,1);
} finally { await repositorio.fechar(); await pool.end(); }
