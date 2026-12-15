import type { Pool } from "pg";
import { sessaoDoLead } from "./memoria.js";

export interface ContatoPendencia {
  leadId: string;
  provedor: string;
  instancia: string;
}

export interface PendenciaAtendente {
  id: string;
  atendimentoAnterior: string;
  opcoes: Record<string, string>;
}

export interface PendenciasAtendente {
  abrir(contato: ContatoPendencia, pendencia: PendenciaAtendente): Promise<void>;
  aberta(contato: ContatoPendencia): Promise<PendenciaAtendente | null>;
  reivindicar(id: string): Promise<boolean>;
  resolver(id: string, concluida: boolean): Promise<void>;
  limparCiclo(atendimento: string, leadId?: string): Promise<void>;
}

export class PendenciasAtendentePostgres implements PendenciasAtendente {
  constructor(private readonly banco: Pick<Pool,"query">) {}

  async abrir(c: ContatoPendencia, p: PendenciaAtendente) {
    const r = await this.banco.query(
      `INSERT INTO automacao_infra.pendencia_escolha_atendente AS atual
        (id,lead_id,provedor,instancia,atendimento_anterior_id,opcoes)
        VALUES ($1,$2,$3,$4,$5,$6::jsonb)
        ON CONFLICT (lead_id,provedor,instancia) DO UPDATE SET
          id=EXCLUDED.id,atendimento_anterior_id=EXCLUDED.atendimento_anterior_id,
          opcoes=EXCLUDED.opcoes,estado='AGUARDANDO',atualizado_em=now()
        WHERE atual.estado <> 'PROCESSANDO'`,
      [p.id,c.leadId,c.provedor,c.instancia,p.atendimentoAnterior,JSON.stringify(p.opcoes)]);
    if (r.rowCount !== 1) throw new Error("ESCOLHA_ANTERIOR_EM_PROCESSAMENTO");
  }

  async aberta(c: ContatoPendencia) {
    const { rows } = await this.banco.query<PendenciaAtendente>(
      `SELECT id,atendimento_anterior_id AS "atendimentoAnterior",opcoes
        FROM automacao_infra.pendencia_escolha_atendente
        WHERE lead_id=$1 AND provedor=$2 AND instancia=$3 AND estado='AGUARDANDO'`,
      [c.leadId,c.provedor,c.instancia]);
    return rows[0] ?? null;
  }

  async reivindicar(id: string) {
    const r = await this.banco.query(
      `UPDATE automacao_infra.pendencia_escolha_atendente SET estado='PROCESSANDO',atualizado_em=now()
        WHERE id=$1 AND estado='AGUARDANDO'`, [id]);
    return r.rowCount === 1;
  }

  async resolver(id: string, concluida: boolean) {
    await this.banco.query(
      `UPDATE automacao_infra.pendencia_escolha_atendente SET estado=$2,atualizado_em=now()
        WHERE id=$1 AND estado='PROCESSANDO'`,
      [id, concluida ? "CONCLUIDA" : "AGUARDANDO"]);
  }

  async limparCiclo(atendimento: string, leadId?: string) {
    // CTEs fazem a limpeza no mesmo commit, sem apagar envios aceitos ou incertos.
    await this.banco.query(
      `WITH memoria AS (DELETE FROM public.n8n_chat_histories WHERE session_id IN ($1,$2))
        UPDATE public.follow_ups_temporary SET status='CANCELADO_SAIDA_CLIENTE',updated_at=now()
        WHERE crm_atendimento_id=$1 AND enviado_em IS NULL AND whatsapp_message_id IS NULL
          AND status NOT IN ('ENVIADO','EM_ENVIO','INCERTO','CANCELADO_SAIDA_CLIENTE')`,
      [atendimento, leadId ? sessaoDoLead(leadId) : null]);
  }
}
