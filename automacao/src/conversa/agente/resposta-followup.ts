import type { Pool } from "pg";
import type { MensagemRecebida } from "../entrada.js";

export type RespostaFollowup = { escolha:"sim" | "nao"; atendimentoId:string } | null;

export class RespostasFollowupPostgres {
  constructor(private readonly banco: Pick<Pool,"query">) {}

  async identificar(m: MensagemRecebida, lead: string): Promise<RespostaFollowup> {
    if (m.conteudo.tipo !== "clique" || !m.mensagemRespondidaId) return null;
    // O executor grava [sim, nao] no comprovante. Usar esses IDs, nao o texto
    // exibido nem a configuracao de hoje, que pode ter mudado desde o envio.
    const r = await this.banco.query<{sim:string;nao:string;atendimentoId:string}>(
      `SELECT botoes->0->>'id' AS sim, botoes->1->>'id' AS nao, crm_atendimento_id AS "atendimentoId"
       FROM public.follow_ups_temporary
       WHERE lead_id=$1 AND whatsapp_message_id=$2
         AND executor='TYPESCRIPT' AND status='ENVIADO' LIMIT 2`,
      [lead,m.mensagemRespondidaId]);
    const item = r.rows[0];
    if (r.rows.length !== 1 || !item?.sim || !item.nao || item.sim === item.nao) return null;
    const escolha = m.conteudo.opcaoId === item.nao ? "nao" : m.conteudo.opcaoId === item.sim ? "sim" : null;
    return escolha ? {escolha,atendimentoId:item.atendimentoId} : null;
  }

  async recusar(lead: string, atendimento: string, telefone: string) {
    await this.banco.query(
      `INSERT INTO public.follow_up_opt_outs(lead_id,wa_id,atendimento_id,origem)
       VALUES ($1,$2,$3,'BOTAO_NAO') ON CONFLICT(lead_id) DO NOTHING`,
      [lead,telefone,atendimento]);
  }
}
