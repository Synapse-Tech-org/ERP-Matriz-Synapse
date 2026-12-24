import type { Pool, PoolClient } from "pg";
import { calendario, dentroDoExpediente, type Expediente } from "../sistematicas/regras.js";
import { lerExpedienteCrm, lerExpedienteFaq } from "../conversa/agente/expediente-transferencia.js";
import { chaveLimpezaFollowup } from "./configuracao-limpeza.js";

const fuso = "America/Sao_Paulo";
const minutoMs = 60000;
const diaMs = 86400000;
const minutos = (hora: string) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));

export function lerExpedienteLimpeza(parametros: Map<string, unknown>): Expediente[] | undefined {
  const bruto = parametros.get("sistematicas.expediente");
  if (typeof bruto === "string" && bruto.trim()) {
    try {
      const faixas: Expediente[] = JSON.parse(bruto);
      dentroDoExpediente({ data: "", dia: 0, hora: "00:00" }, faixas);
      if (faixas.length) return faixas;
    } catch { return []; } // Horario explicito invalido: nao cancelar pela FAQ.
  }
  const horarioCliente = [...parametros].filter(([chave]) => chave.startsWith("alerta.horario_cliente."));
  if (!horarioCliente.length) return undefined;
  return lerExpedienteCrm(horarioCliente.map(([chave, valor]) => ({ chave, valor }))) ?? [];
}

export function ultimoFechamento(agora: number, faixas: readonly Expediente[]): number | undefined {
  const local = calendario(new Date(agora), fuso);
  const meiaNoiteLocal = Date.parse(local.data + "T00:00:00Z");
  for (let dias = 0; dias <= 7; dias++) {
    const dia = new Date(meiaNoiteLocal - dias * diaMs);
    const fim = faixas.filter(f => f.dia === dia.getUTCDay()).map(f => f.fim).sort().at(-1);
    if (!fim) continue;
    const alvo = dia.getTime() + minutos(fim) * minutoMs;
    let instante = alvo;
    for (let i = 0; i < 3; i++) {
      const horaLocal = calendario(new Date(instante), fuso);
      instante += alvo - (Date.parse(horaLocal.data + "T00:00:00Z") + minutos(horaLocal.hora) * minutoMs);
    }
    if (agora >= instante + 5 * minutoMs) return instante;
  }
  return undefined;
}

export class LimpezaExpedienteFollowup {
  constructor(private readonly crm: Pool, private readonly agora: () => number = Date.now) {}

  async executar(db: PoolClient, rodadaId: string, expediente?: Expediente[], leadTeste?: string) {
    const toggle = await db.query("SELECT valor FROM automacao_infra.prompt_conversa WHERE chave=$1", [chaveLimpezaFollowup]);
    if (toggle.rows[0]?.valor !== "true") return undefined;
    let horario = expediente;
    if (horario === undefined) {
      try {
        const faq = await this.crm.query<{ pergunta: string; resposta: string }>(
          "SELECT concat_ws(' ',nome,pergunta) AS pergunta,resposta FROM public.faq ORDER BY id");
        horario = lerExpedienteFaq(faq.rows);
      } catch { horario = []; }
    }
    const corte = ultimoFechamento(this.agora(), horario);
    if (corte === undefined) {
      await db.query(`UPDATE automacao_infra.followup_rodada
        SET resultados=resultados || '{"LIMPEZA_SEM_EXPEDIENTE":1}'::jsonb WHERE id=$1`, [rodadaId]);
      return undefined;
    }
    // ADIADO so e gravado quando o CRM nega a reserva antes de chamar o provedor.
    // As demais reservas podem exigir conciliacao; preserve os comprovantes e historicos legados.
    await db.query(`WITH cancelados AS (
      UPDATE public.follow_ups_temporary
      SET status='CANCELADO_FIM_EXPEDIENTE',motivo_operacional='FIM_EXPEDIENTE',updated_at=now()
      WHERE executor='TYPESCRIPT' AND status='ADIADO' AND lead_ultima_mensagem_em<$2
        AND enviado_em IS NULL AND whatsapp_message_id IS NULL AND crm_mensagem_id IS NULL
        AND encerrado_em IS NULL AND ($3::text IS NULL OR lead_id=$3::text)
      RETURNING 1
    )
    UPDATE automacao_infra.followup_rodada SET resultados=(resultados-'LIMPEZA_SEM_EXPEDIENTE') ||
      jsonb_build_object('FOLLOWUPS_CANCELADOS_FIM_EXPEDIENTE',
        coalesce((resultados->>'FOLLOWUPS_CANCELADOS_FIM_EXPEDIENTE')::integer,0)+(SELECT count(*) FROM cancelados))
    WHERE id=$1`, [rodadaId, new Date(corte), leadTeste ?? null]);
    return corte;
  }
}
