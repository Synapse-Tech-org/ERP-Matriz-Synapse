import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { PgBoss } from "pg-boss";
import { carregarRestricaoNumeros } from "../compartilhado/restricao-numeros.js";
import { carregarCanal } from "../followup/configuracao.js";
import { HttpJson, textoObrigatorio } from "../followup/http.js";
import type { ConfiguracaoBanco } from "../operacao/configuracao.js";
import { criarAdaptadorEntrada } from "./adaptador.js";
import { canalDeConversa } from "./envio-texto.js";
import { canalLista } from "./envio-lista.js";
import { MemoriaAgente } from "./agente/memoria.js";
import { modeloOpenAI } from "./agente/openai.js";
import { criarTurnoWebhook } from "./agente/turno-webhook.js";
import { lerPrompts, type Parametro } from "./agente/prompts.js";
import type { MensagemRecebida } from "./entrada.js";
import type { EntradaConversa } from "./webhook.js";
import { diagnosticoHttpConversa } from "./diagnostico-http.js";
import type { DecisaoConversa } from "./decisoes.js";
import { PendenciasAtendentePostgres } from "./agente/pendencia-atendente.js";
import type { Descartes } from "./descartes.js";

const fila = "conversa-agente-texto";

// Publicar apenas codigos conhecidos: erros de banco/HTTP podem conter dados do lead.
export function codigoSeguro(e: unknown) {
  const msg = e instanceof Error ? e.message : "";
  return diagnosticoHttpConversa(msg) || /^(?:HTTP_[0-9]{3}(?:_[A-Z_]+)?|PROMPT_NAO_CONFIGURADO:conversa\.ia\.prompt\.[a-z_]+|[A-Z][A-Z_]{2,80})$/.test(msg)
    ? msg : "FALHA_TURNO_CONVERSA";
}

export async function iniciarConversa(env: NodeJS.ProcessEnv, banco: ConfiguracaoBanco,
  prompts: { listarPrompts(): Promise<Parametro[]> }, avisar: (codigo: string) => void) {
  const publico = carregarRestricaoNumeros(env);
  if (!publico.habilitada || !publico.numeros.length) throw new Error("CONVERSA_EXIGE_PUBLICO_TESTE");
  if (env.AUTOMACAO_CONVERSA_MODO !== "AGENTE_IA") throw new Error("MODO_CONVERSA_NAO_IMPLEMENTADO");
  const token = textoObrigatorio(env.AUTOMACAO_WEBHOOK_REPASSE_TOKEN);
  textoObrigatorio(env.SYNAPSE_TOKEN_INTERNO);
  // Defaults do EV-01: o router classifica, os outros dois respondem.
  const modeloAtendimento = env.AUTOMACAO_CONVERSA_MODELO_ATENDIMENTO?.trim() || "gpt-6-luna";
  const modelos = { modeloRouter: env.AUTOMACAO_CONVERSA_MODELO_ROUTER?.trim() || "gpt-5.6-terra",
    modeloInstitucional: modeloAtendimento, modeloTriagem: modeloAtendimento };
  const canal = carregarCanal(env);
  const http = new HttpJson(10000);
  const agente = { prompts, modelo: modeloOpenAI(env), canal: canalDeConversa(canal, http, publico) };
  lerPrompts(await prompts.listarPrompts());
  const pool = new Pool({ ...banco, max: 2, connectionTimeoutMillis: 5000, statement_timeout: 15000 });
  pool.on("error", () => avisar("BANCO_CONVERSA_INDISPONIVEL"));
  const boss = new PgBoss({ schema: "automacao_fila", db: { executeSql: (sql, args) => pool.query(sql, args) } });
  boss.on("error", () => avisar("FILA_CONVERSA_INDISPONIVEL"));
  const numeros = new Set(publico.numeros);
  const processar = criarTurnoWebhook(env, { agente, modelos, http, memoria: new MemoriaAgente(pool),
    pendencias:new PendenciasAtendentePostgres(pool),
    listas:canalLista(canal,new HttpJson(10000),numeros) });
  const instancia = canal.tipo === "meta" ? canal.numero : canal.instancia;
  async function registrarDescartes(descartes: Descartes) {
    // Um registro por repasse, sem guardar telefone, texto ou identidade da mensagem.
    await pool.query(`INSERT INTO automacao_infra.followup_rodada
      (id,fluxo,status,finalizado_em,resultados)
      VALUES ($1,'conversa-agente','discarded',now(),$2)`,
      [randomUUID(), JSON.stringify({ descartes })]);
  }
  async function fechar() {
    try { await boss.stop({ graceful: true, timeout: 85000 }); }
    finally { await pool.end(); }
  }
  try {
    await boss.start();
    await boss.createQueue(fila, { retryLimit: 0, expireInSeconds: 180, retentionSeconds: 600, deleteAfterSeconds: 3600 });
    await boss.work<MensagemRecebida>(fila, { localConcurrency: 1 }, async jobs => {
      for (const { id, data } of jobs) {
        // A chave primaria do painel continua protegendo depois da limpeza dos jobs.
        const nova = await pool.query("INSERT INTO automacao_infra.followup_rodada(id,fluxo) VALUES($1,'conversa-agente') ON CONFLICT DO NOTHING RETURNING id", [id]);
        if (!nova.rowCount) {
          // Protege tambem quando a primeira execucao termina entre a consulta e o envio a fila.
          try { await registrarDescartes({ DUPLICADO:1 }); }
          catch { avisar("DESCARTE_DUPLICADO_NAO_PERSISTIDO"); }
          continue;
        }
        let status = "success", motivo: string;
        const decisoes: DecisaoConversa[] = [];
        try {
          motivo = numeros.has(data.telefone) && data.provedor === canal.tipo && data.instancia === instancia
            ? await processar(id, data, decisao => decisoes.push(decisao)) : "FORA_DO_PUBLICO";
        } catch (e) { motivo = codigoSeguro(e); status = "error"; }
        // Reusa o registro operacional; guarda somente codigos, inclusive quando o turno falha.
        await pool.query("UPDATE automacao_infra.followup_rodada SET finalizado_em=now(),status=$2,motivo=$3,resultados=$4 WHERE id=$1",
          [id,status,motivo,JSON.stringify({decisoes})]);
        if (status === "error") throw new Error(motivo);
      }
    });
    const entrada: EntradaConversa = { token, numeros, adaptador: criarAdaptadorEntrada(canal), registrarDescartes,
      async enfileirar(id, mensagem) {
        // O historico tambem reconhece duplicatas depois que o job original sai da fila.
        const anterior = await pool.query("SELECT 1 FROM automacao_infra.followup_rodada WHERE id=$1", [id]);
        return !anterior.rowCount && (await boss.send(fila, mensagem, { id })) !== null;
      } };
    return { entrada, fechar };
  } catch (e) { await fechar(); throw e; }
}
