import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { PgBoss } from "pg-boss";
import { HttpJson } from "../followup/http.js";
import type { ConfiguracaoBanco } from "../operacao/configuracao.js";
import { ProcessarCicloFunil, falhaFunil, pararRodada } from "./ciclo.js";
import { ControleFunilPostgres } from "./controle-postgres.js";
import { ClienteCrmFunil } from "./crm.js";
import { FonteFunilPostgres } from "./fonte-postgres.js";
import { ClassificadorJev, classificarErroJev } from "./jev.js";

const FILA = "classificacao-funil";
const CURSOR = "typescript";
const PAGINA = 50;
const ORCAMENTO_RODADA_MS = 180000;
const LOCK = 17026017;
const TEMPO_REDE_MS = 15000;

export class RuntimeFunil {
  private readonly db: Pool;
  private readonly crmDb: Pool | undefined;
  private readonly fila: PgBoss;
  private readonly crm: ClienteCrmFunil;
  private readonly fonte: FonteFunilPostgres | undefined;
  private readonly ia: ClassificadorJev | undefined;

  constructor(banco: ConfiguracaoBanco, env: NodeJS.ProcessEnv, avisar: (codigo: string) => void) {
    const token = env.SYNAPSE_TOKEN_INTERNO?.trim();
    if (!token) throw new Error("FUNIL_TOKEN_INTERNO_CRM_AUSENTE");
    const limites = { statement_timeout: 15000, connectionTimeoutMillis: 5000 };
    this.db = new Pool({ ...banco, ...limites, max: 3 });
    if (env.POSTGRES_DB && env.POSTGRES_USER && env.POSTGRES_PASSWORD) {
      this.crmDb = new Pool({ ...limites, max: 1,
        host: env.POSTGRES_HOST || "postgres", port: Number(env.POSTGRES_PORT || 5432),
        database: env.POSTGRES_DB, user: env.POSTGRES_USER, password: env.POSTGRES_PASSWORD });
      this.crmDb.on("error", () => avisar("FUNIL_BANCO_CRM_INDISPONIVEL"));
      this.fonte = new FonteFunilPostgres(this.crmDb);
    }
    this.db.on("error", () => avisar("FUNIL_BANCO_TECNICO_INDISPONIVEL"));
    this.fila = new PgBoss({ schema: "automacao_fila", db: { executeSql: (s, v) => this.db.query(s, v) } });
    this.fila.on("error", () => avisar("FUNIL_FILA_INDISPONIVEL"));
    const base = (env.AUTOMACAO_CRM_URL || "http://synapse-backend-internal:8080").replace(/\/$/, "");
    this.crm = new ClienteCrmFunil(base, token, new HttpJson(TEMPO_REDE_MS));
    const chaveJev = env.JEV_API_KEY?.trim();
    if (chaveJev) this.ia = new ClassificadorJev(chaveJev, new HttpJson(TEMPO_REDE_MS, fetch, classificarErroJev));
  }

  async iniciar() {
    await this.fila.start();
    await this.fila.createQueue(FILA, { policy: "singleton", retryLimit: 0, expireInSeconds: 300 });
    await this.fila.work(FILA, { localConcurrency: 1, includeMetadata: true }, async ([job]) => {
      if (job && Date.now() - new Date(job.createdOn).getTime() < 300000) await this.rodada();
    });
    await this.fila.schedule(FILA, "*/5 * * * *");
  }

  async fechar() {
    try { await this.fila.stop({ graceful: true, timeout: 60000 }); }
    finally { await this.crmDb?.end(); await this.db.end(); }
  }

  private async rodada() {
    const db = await this.db.connect();
    const id = randomUUID();
    const resultados: Record<string, number> = {};
    const registrar = (codigo: string) => { resultados[codigo] = (resultados[codigo] ?? 0) + 1; };
    let bloqueado = false, descartarConexao = false, iniciou = false;
    const iniciarRegistro = async () => {
      await db.query("INSERT INTO automacao_infra.followup_rodada(id,fluxo) VALUES($1,$2)", [id, FILA]);
      iniciou = true;
    };
    try {
      bloqueado = (await db.query("SELECT pg_try_advisory_lock($1::bigint) AS ok", [LOCK])).rows[0]?.ok === true;
      if (!bloqueado) return;
      await db.query("UPDATE automacao_infra.followup_rodada SET status='crashed',finalizado_em=now(),"
        + " resultados='{\"FALHA_RODADA_INTERROMPIDA\":1}' WHERE fluxo=$1 AND status='running'", [FILA]);
      const politica = await this.crm.politica();
      if (!politica.habilitada) return;
      await iniciarRegistro();
      // Credencial ausente e um erro operacional somente se o CRM ligar o fluxo.
      if (!this.ia) { registrar("CONFIG_FUNIL_JEV_API_KEY_AUSENTE"); return; }
      if (!this.fonte) { registrar("CONFIG_FUNIL_BANCO_CRM_AUSENTE"); return; }
      const catalogo = await this.crm.catalogo();
      if (!catalogo.length) { registrar("CATALOGO_VAZIO"); return; }
      const prazos = Date.now() + ORCAMENTO_RODADA_MS;
      const cursor = await db.query<{ ultimo_atendimento_id: string }>(
        "SELECT ultimo_atendimento_id FROM public.ev17_cursores WHERE chave=$1", [CURSOR]);
      const pagina = await this.fonte.pagina(cursor.rows[0]?.ultimo_atendimento_id || null, politica.inatividadeMinutos, PAGINA);
      const processar = new ProcessarCicloFunil(this.fonte, new ControleFunilPostgres(db), this.crm, this.ia);
      let processados = 0;
      for (const candidato of pagina) {
        if (Date.now() >= prazos) break;
        const codigo = await processar.executar(candidato, catalogo, politica.inatividadeMinutos);
        registrar(codigo);
        if (pararRodada(codigo)) break;
        await db.query("INSERT INTO public.ev17_cursores(chave,ultimo_atendimento_id) VALUES($1,$2) "
          + "ON CONFLICT(chave) DO UPDATE SET ultimo_atendimento_id=excluded.ultimo_atendimento_id,atualizado_em=now()",
        [CURSOR, candidato.atendimentoId]);
        processados++;
      }
      if (!pagina.length) registrar("SEM_CANDIDATOS");
      if (processados === pagina.length && pagina.length < PAGINA)
        await db.query("DELETE FROM public.ev17_cursores WHERE chave=$1", [CURSOR]);
    } catch (erro) {
      if (!bloqueado) { descartarConexao = true; throw erro; }
      registrar(iniciou ? "FALHA_RODADA_FUNIL" : "CONFIG_FUNIL_INDISPONIVEL_OU_INVALIDA");
      if (!iniciou) await iniciarRegistro();
      throw erro;
    } finally {
      try {
        if (iniciou) await db.query("UPDATE automacao_infra.followup_rodada SET status=$2,finalizado_em=now(),resultados=$3 WHERE id=$1",
          [id, Object.keys(resultados).some(falhaFunil) ? "error" : "success", JSON.stringify(resultados)]);
      } finally {
        try { if (bloqueado) await db.query("SELECT pg_advisory_unlock($1::bigint)", [LOCK]); }
        catch { descartarConexao = true; }
        finally { db.release(descartarConexao); }
      }
    }
  }
}
