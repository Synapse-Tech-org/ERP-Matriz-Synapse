import type { Pool, PoolClient } from "pg";
import type { CandidatoFunil, FonteFunil, MensagemFunil } from "./contratos.js";

const CANDIDATOS = `SELECT l.id AS "leadId", a.id AS "atendimentoId",
  l.etapa_atendimento_id AS "etapaAtualId", entrada.id AS "entradaId",
  ultima.id AS "ultimaIaId", ultima.enviado_em::text AS "ultimaIaEm"
  FROM public.lead l
  JOIN public.atendimento a ON a.lead_id=l.id AND a.status='EM_IA'
  CROSS JOIN LATERAL (
    SELECT m.id,m.enviado_em,m.remetente_tipo FROM public.mensagem m
    WHERE m.atendimento_id=a.id AND m.remetente_tipo IN ('IA','LEAD','ATENDENTE')
    ORDER BY m.enviado_em DESC,m.id DESC LIMIT 1
  ) ultima
  CROSS JOIN LATERAL (
    SELECT m.id FROM public.mensagem m WHERE m.atendimento_id=a.id AND m.remetente_tipo='LEAD'
    ORDER BY m.enviado_em DESC,m.id DESC LIMIT 1
  ) entrada
  WHERE ultima.remetente_tipo='IA' AND ultima.enviado_em <= now()-make_interval(mins => $1::integer)
    AND NOT EXISTS (SELECT 1 FROM public.atendimento h WHERE h.lead_id=l.id AND h.status='EM_ATENDIMENTO')`;

export class FonteFunilPostgres implements FonteFunil {
  constructor(private readonly pool: Pool) {}

  private async ler<T>(consulta: (cliente: PoolClient) => Promise<T>): Promise<T> {
    const cliente = await this.pool.connect();
    try {
      await cliente.query("BEGIN READ ONLY");
      await cliente.query("SELECT set_config('app.papel','SERVICO',true)");
      const resultado = await consulta(cliente);
      await cliente.query("COMMIT");
      return resultado;
    } catch (erro) {
      await cliente.query("ROLLBACK");
      throw erro;
    } finally {
      cliente.release();
    }
  }

  async pagina(apos: string | null, inatividadeMinutos: number, limite: number) {
    return this.ler(async c => (await c.query<CandidatoFunil>(
      CANDIDATOS + ` AND ($2::uuid IS NULL OR a.id>$2) ORDER BY a.id LIMIT $3`,
      [inatividadeMinutos, apos, limite])).rows);
  }

  async contexto(candidato: CandidatoFunil, inatividadeMinutos: number) {
    const { leadId, atendimentoId, entradaId, ultimaIaId, ultimaIaEm, etapaAtualId } = candidato;
    // Mesma leitura tanto antes quanto depois da JEV. O historico vem em ordem cronologica.
    const sql = `WITH vigente AS (
      ${CANDIDATOS}
      AND l.id=$2 AND a.id=$3 AND entrada.id=$4 AND ultima.id=$5
      AND ultima.enviado_em=$6::timestamptz AND l.etapa_atendimento_id IS NOT DISTINCT FROM $7::uuid
    )
    SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m."enviadoEm",m.id),'[]'::jsonb) AS mensagens
    FROM vigente
    LEFT JOIN LATERAL (
      SELECT msg.id,msg.remetente_tipo::text AS "remetenteTipo",msg.tipo::text,
             right(COALESCE(msg.conteudo,''),18000) AS conteudo,
             to_char(msg.enviado_em AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "enviadoEm"
      FROM public.mensagem msg JOIN public.atendimento origem ON origem.id=msg.atendimento_id
      WHERE origem.lead_id=vigente."leadId"
      ORDER BY msg.enviado_em DESC,msg.id DESC LIMIT 500
    ) m ON true
    GROUP BY vigente."atendimentoId"`;
    return this.ler(async c => {
      const r = await c.query<{ mensagens: MensagemFunil[] }>(sql,
        [inatividadeMinutos, leadId, atendimentoId, entradaId, ultimaIaId, ultimaIaEm, etapaAtualId]);
      return r.rows[0]?.mensagens ?? null;
    });
  }
}
