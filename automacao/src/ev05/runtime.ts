import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { Pool, type PoolClient } from "pg";
import { objeto } from "../conversa/json.js";
import { MemoriaAgente } from "../conversa/agente/memoria.js";
import type { ConfiguracaoBanco } from "../operacao/configuracao.js";
import type { Pedido, ProcessarEv05 } from "./processar.js";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function registrarEv05(app: FastifyInstance, token: string, header: string,
  obter: () => Pick<RuntimeEv05, "aceitar"> | undefined) {
  app.post("/internal/v1/ev05/resumo", { bodyLimit: 2048 }, async (req, reply) => {
    const informado = req.headers[header.toLowerCase()];
    if (!token || typeof informado !== "string" || Buffer.byteLength(informado) !== Buffer.byteLength(token) ||
        !timingSafeEqual(Buffer.from(informado), Buffer.from(token))) return reply.code(401).send();
    const { atendimentoId, leadId } = objeto(req.body);
    const id = req.headers["idempotency-key"];
    if (typeof id !== "string" || !uuid.test(id) || typeof atendimentoId !== "string" ||
        !uuid.test(atendimentoId) || typeof leadId !== "string" || !uuid.test(leadId))
      return reply.code(400).send();
    const runtime = obter();
    if (!runtime) return reply.code(503).send();
    try {
      const codigo = await runtime.aceitar({ solicitacaoId: id.toLowerCase(),
        atendimentoId: atendimentoId.toLowerCase(), leadId: leadId.toLowerCase() });
      return reply.code(codigo).send();
    } catch { return reply.code(503).send(); }
  });
}

export class RuntimeEv05 {
  private pool: Pool;
  private timer: NodeJS.Timeout;
  private ativo: Promise<void> | undefined;

  constructor(banco: ConfiguracaoBanco, private fluxo: ProcessarEv05, private avisar: () => void) {
    this.pool = new Pool({ ...banco, max: 2, connectionTimeoutMillis: 2000, statement_timeout: 3000 });
    this.pool.on("error", avisar);
    // Recuperar apenas pedidos do webhook, inclusive apos reiniciar. Nunca consultar a base de leads.
    this.timer = setInterval(() => this.iniciar(), 15000);
    this.timer.unref();
    this.iniciar();
  }

  async aceitar(p: Pedido) {
    const r = await this.pool.query(`INSERT INTO public.ev05_solicitacoes_automacao
      (solicitacao_id, atendimento_id, lead_id, execucao_id, estado)
      VALUES ($1,$2,$3,$4,'TS_PENDENTE') ON CONFLICT DO NOTHING`,
      [p.solicitacaoId, p.atendimentoId, p.leadId, "ev_" + p.solicitacaoId]);
    if (r.rowCount) { this.iniciar(); return 202; }
    const replay = await this.pool.query(`SELECT 1 FROM public.ev05_solicitacoes_automacao
      WHERE solicitacao_id=$1 AND atendimento_id=$2 AND lead_id=$3`, [p.solicitacaoId,p.atendimentoId,p.leadId]);
    return replay.rowCount ? 200 : 409;
  }

  private iniciar() {
    this.ativo ??= this.drenar().catch(this.avisar).finally(() => { this.ativo = undefined; });
  }

  async fechar() {
    clearInterval(this.timer);
    await this.ativo;
    await this.pool.end();
  }

  private async drenar() {
    const db = await this.pool.connect();
    db.on("error", this.avisar);
    let descartar = false;
    try {
      // Um executor por banco. O mesmo cliente mantem o lock ate terminar a reserva e a escrita.
      const lock = await db.query("SELECT pg_try_advisory_lock(hashtextextended('synapse:ev05',0)) AS ok");
      if (!lock.rows[0].ok) return;
      try {
        const { rows } = await db.query<Pedido & { iniciado: boolean }>(`SELECT solicitacao_id AS "solicitacaoId",
          atendimento_id AS "atendimentoId",lead_id AS "leadId",dia_consumo IS NOT NULL AS iniciado
          FROM public.ev05_solicitacoes_automacao WHERE estado IN ('TS_PENDENTE','TS_PROCESSANDO')
          ORDER BY criado_em LIMIT 1`);
        const p = rows[0];
        if (!p) return;
        const id = p.solicitacaoId;
        await db.query("UPDATE public.ev05_solicitacoes_automacao SET estado='TS_PROCESSANDO',atualizado_em=now() WHERE solicitacao_id=$1",[id]);
        await db.query("INSERT INTO automacao_infra.followup_rodada(id,fluxo) VALUES($1,'resumo-manual') ON CONFLICT DO NOTHING",[id]);
        const prompt = await db.query("SELECT valor FROM automacao_infra.prompt_conversa WHERE chave='conversa.ia.prompt.ev05'");
        const etapas = p.iniciado ? await this.fluxo.interromper(p) :
          await this.fluxo.executar(p, prompt.rows[0]?.valor ?? "", limite => this.consumir(db,id,limite), new MemoriaAgente(db));
        const sucesso = (etapas.includes("RESUMO_SALVO") || etapas.includes("RESUMO_REAPROVEITADO")) &&
          !etapas.some(c => c.startsWith("FALHA"));
        await db.query(`WITH fim AS (UPDATE automacao_infra.followup_rodada SET status=$2,finalizado_em=now(),
          resultados=$3 WHERE id=$1 AND fluxo='resumo-manual')
          UPDATE public.ev05_solicitacoes_automacao SET estado=$4,atualizado_em=now() WHERE solicitacao_id=$1`,
          [id, sucesso ? "success" : "error", Object.fromEntries(etapas.map(c => [c,1])), sucesso ? "TS_OK" : "TS_ERRO"]);
      } finally {
        await db.query("SELECT pg_advisory_unlock(hashtextextended('synapse:ev05',0))");
      }
    } catch (e) { descartar = true; throw e; }
    finally { db.off("error", this.avisar); db.release(descartar); }
  }

  private async consumir(db: PoolClient, id: string, limite: number) {
    // Uma tentativa incerta tambem consome cota; nunca repetir o modelo apos queda.
    const r = await db.query(`WITH hoje AS (SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS dia)
      UPDATE public.ev05_solicitacoes_automacao SET dia_consumo=hoje.dia FROM hoje
      WHERE solicitacao_id=$1 AND dia_consumo IS NULL AND
      (SELECT count(*) FROM public.ev05_solicitacoes_automacao WHERE dia_consumo=hoje.dia)<$2`, [id,limite]);
    return r.rowCount === 1;
  }
}
