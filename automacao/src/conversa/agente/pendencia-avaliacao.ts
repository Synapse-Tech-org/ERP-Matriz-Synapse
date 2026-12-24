import type { Pool } from "pg";
import { JANELA_AVALIACAO_MINUTOS, telefoneDaAvaliacao, type AvaliacaoPendente } from "./avaliacao.js";
import type { MensagemRecebida } from "../entrada.js";

const limpar = `estado='ENCERRADA', telefone=NULL, mensagem_original_id=NULL, opcoes=NULL`;

export class PendenciasAvaliacaoPostgres {
  constructor(private readonly banco: Pick<Pool,"query">) {}

  async suprimir(atendimentoId: string) {
    // #sair grava antes de chamar o CRM. O evento de finalizacao pode sair imediatamente.
    await this.banco.query(`INSERT INTO automacao_infra.pendencia_avaliacao (atendimento_id,estado)
      VALUES ($1,'SUPRIMIDA') ON CONFLICT DO NOTHING`, [atendimentoId]);
  }

  async reservar(atendimentoId: string) {
    const r = await this.banco.query(`INSERT INTO automacao_infra.pendencia_avaliacao (atendimento_id,estado)
      VALUES ($1,'RESERVADA') ON CONFLICT DO NOTHING`, [atendimentoId]);
    return r.rowCount === 1;
  }

  async abrir(p: AvaliacaoPendente) {
    // Assim como a chave por telefone do EV-08, apenas o convite mais recente
    // fica vigente. Outra pesquisa nao pode reaparecer depois de encerrar esta.
    const r = await this.banco.query(`WITH novo AS (
      UPDATE automacao_infra.pendencia_avaliacao SET
        estado='AGUARDANDO',atendente_id=$2,provedor=$3,instancia=$4,telefone=$5,
        mensagem_original_id=$6,opcoes=$7::jsonb,iniciado_em=$8
        WHERE atendimento_id=$1 AND estado='RESERVADA'
        RETURNING atendimento_id,provedor,instancia,telefone,iniciado_em
      ), anteriores AS (
        UPDATE automacao_infra.pendencia_avaliacao AS a SET ${limpar} FROM novo n
        WHERE a.atendimento_id<>n.atendimento_id AND a.estado='AGUARDANDO'
          AND a.provedor=n.provedor AND a.instancia=n.instancia AND a.telefone=n.telefone
          AND a.iniciado_em<=n.iniciado_em
      ) SELECT atendimento_id FROM novo`,
    [p.atendimentoId,p.atendenteId,p.provedor,p.instancia,telefoneDaAvaliacao(p.telefone),p.mensagemOriginalId,
      JSON.stringify(p.opcoes),p.iniciadoEm]);
    if (r.rowCount !== 1) throw new Error("AVALIACAO_PENDENCIA_NAO_PERSISTIDA");
  }

  async vigente(m: MensagemRecebida, agora: Date) {
    const { rows } = await this.banco.query<Omit<AvaliacaoPendente,"iniciadoEm"> & { iniciadoEm: Date }>(
      `SELECT atendimento_id AS "atendimentoId",atendente_id AS "atendenteId",provedor,instancia,
         telefone,mensagem_original_id AS "mensagemOriginalId",opcoes,iniciado_em AS "iniciadoEm"
       FROM automacao_infra.pendencia_avaliacao
       WHERE provedor=$1 AND instancia=$2 AND telefone=$3 AND estado='AGUARDANDO'
         AND iniciado_em <= $4::timestamptz AND iniciado_em > $4::timestamptz - ($5::int * interval '1 minute')
         AND ($6::text IS NULL OR mensagem_original_id=$6)
       ORDER BY iniciado_em DESC, atendimento_id LIMIT 1`,
      [m.provedor,m.instancia,telefoneDaAvaliacao(m.telefone),agora,JANELA_AVALIACAO_MINUTOS,m.mensagemRespondidaId]);
    const p = rows[0];
    return p ? { ...p,iniciadoEm:p.iniciadoEm.toISOString() } : null;
  }

  async reivindicar(id: string) {
    const r = await this.banco.query(`UPDATE automacao_infra.pendencia_avaliacao
      SET estado='PROCESSANDO' WHERE atendimento_id=$1 AND estado='AGUARDANDO'`, [id]);
    return r.rowCount === 1;
  }

  async resolver(id: string, concluida: boolean) {
    await this.banco.query(`UPDATE automacao_infra.pendencia_avaliacao
      SET ${concluida ? limpar : "estado='AGUARDANDO'"} WHERE atendimento_id=$1 AND estado='PROCESSANDO'`, [id]);
  }

  async expirar() {
    await this.banco.query(`UPDATE automacao_infra.pendencia_avaliacao SET ${limpar}
      WHERE estado IN ('AGUARDANDO','PROCESSANDO') AND iniciado_em <= now() - ($1::int * interval '1 minute')`,
    [JANELA_AVALIACAO_MINUTOS]);
  }
}
