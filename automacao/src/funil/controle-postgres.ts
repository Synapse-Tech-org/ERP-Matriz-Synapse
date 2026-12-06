import type { PoolClient } from "pg";
import type { CicloFunil, ControleCiclos } from "./ciclo.js";
import type { CandidatoFunil } from "./contratos.js";

const TABELA = "automacao_infra.funil_ciclo";
const CHAVE = "lead_id=$1 AND entrada_id=$2";

export class ControleFunilPostgres implements ControleCiclos {
  constructor(private readonly db: PoolClient) {}

  async ler(c: CandidatoFunil) {
    const r = await this.db.query<CicloFunil>(
      'SELECT estado,etapa_destino_id AS "etapaId",contexto_hash AS "contextoHash",'
      + 'tentativas_crm AS "tentativasCrm" FROM ' + TABELA + " WHERE " + CHAVE, [c.leadId, c.entradaId]);
    return r.rows[0] ?? null;
  }
  async reservar(c: CandidatoFunil) {
    const r = await this.db.query("INSERT INTO " + TABELA + " (lead_id,entrada_id,estado)"
      + " VALUES ($1,$2,'ANALISANDO') ON CONFLICT DO NOTHING", [c.leadId, c.entradaId]);
    return r.rowCount === 1;
  }
  async liberar(c: CandidatoFunil) {
    await this.db.query("DELETE FROM " + TABELA + " WHERE " + CHAVE + " AND estado='ANALISANDO'",
      [c.leadId, c.entradaId]);
  }
  async decidir(c: CandidatoFunil, etapaId: string, contextoHash: string) {
    await this.atualizar(c, "estado='DECIDIDO',etapa_destino_id=$3,contexto_hash=$4", [etapaId, contextoHash]);
  }
  async contarTentativa(c: CandidatoFunil) {
    await this.atualizar(c, "tentativas_crm=tentativas_crm+1");
  }
  async terminar(c: CandidatoFunil, resultado: string) {
    await this.atualizar(c, "estado='TERMINADO',resultado=$3", [resultado]);
  }
  private async atualizar(c: CandidatoFunil, mudanca: string, valores: string[] = []) {
    await this.db.query("UPDATE " + TABELA + " SET " + mudanca + ",atualizado_em=now() WHERE " + CHAVE,
      [c.leadId, c.entradaId, ...valores]);
  }
}
