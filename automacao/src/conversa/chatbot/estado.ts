import type { Pool } from "pg";
import type { ConsultaAgenda, HorarioAgenda } from "./agenda.js";
import type { OpcaoChatbot } from "./configuracao.js";
import type { VinculoChatbot } from "./crm.js";

export interface EstadoChatbot {
  etapa: "menu" | "cpf" | "nome" | "profissional" | "convenio" | "horario" | "consulta";
  servico?: string;
  cpf?: string;
  profissional?: string;
  convenio?: string;
  horarios?: HorarioAgenda[];
  consultas?: ConsultaAgenda[];
  remarcar?: ConsultaAgenda;
  origemLembrete?: true;
  opcoes?: OpcaoChatbot[];
  mensagemId?: string;
}

export type PendenteAgenda = {origem:string; consultaId:string; inicio:string; mensagemId:string; atendimentoId:string};
export class EstadoPostgresChatbot {
  constructor(private readonly banco: Pick<Pool,"query">) {}
  async ler(v: VinculoChatbot) {
    return (await this.banco.query<{estado:EstadoChatbot}>(
      "SELECT estado FROM automacao_infra.chatbot_sessao WHERE lead_id=$1 AND atendimento_id=$2 AND expira_em>now()",
      [v.leadId,v.atendimentoId])).rows[0]?.estado;
  }
  async salvar(v: VinculoChatbot, estado: EstadoChatbot) {
    await this.banco.query("INSERT INTO automacao_infra.chatbot_sessao VALUES($1,$2,$3,now()+interval '24 hours') "+
      "ON CONFLICT(lead_id) DO UPDATE SET atendimento_id=$2,estado=$3,expira_em=EXCLUDED.expira_em",
      [v.leadId,v.atendimentoId,JSON.stringify(estado)]);
  }
  async limpar(lead: string) {
    await this.banco.query("DELETE FROM automacao_infra.chatbot_sessao WHERE lead_id=$1",[lead]);
  }
  async expirar() {
    await this.banco.query("DELETE FROM automacao_infra.chatbot_sessao WHERE expira_em<=now()");
  }
  async reservar(origem: string, v: VinculoChatbot, c: ConsultaAgenda, janela: 24|72) {
    const r=await this.banco.query("INSERT INTO automacao_infra.chatbot_agenda_lembrete "+
      "(origem,consulta_id,janela,lead_id,atendimento_id,agendado_para) VALUES($1,$2,$3,$4,$5,$6) "+
      "ON CONFLICT DO NOTHING RETURNING consulta_id",[origem,c.id,janela,v.leadId,v.atendimentoId,c.inicio]);
    return r.rowCount===1;
  }
  async comprovante(origem:string, c:ConsultaAgenda, janela:24|72, mensagem:string) {
    await this.banco.query("UPDATE automacao_infra.chatbot_agenda_lembrete SET mensagem_id=$4 "+
      "WHERE origem=$1 AND consulta_id=$2 AND janela=$3",[origem,c.id,janela,mensagem]);
  }
  async pendente(v: VinculoChatbot, original: string | null) {
    const r=await this.banco.query<PendenteAgenda>("SELECT origem,consulta_id AS \"consultaId\","+
      "agendado_para::text AS inicio,mensagem_id AS \"mensagemId\",atendimento_id AS \"atendimentoId\" "+
      "FROM automacao_infra.chatbot_agenda_lembrete WHERE lead_id=$1 AND janela=24 AND consumido_em IS NULL "+
      "AND agendado_para>now() AND mensagem_id IS NOT NULL "+
      "AND (($2::text IS NOT NULL AND mensagem_id=$2) OR ($2::text IS NULL AND atendimento_id=$3)) LIMIT 2",
      [v.leadId,original,v.atendimentoId]);
    return r.rows.length===1 ? r.rows[0] : undefined;
  }
  async consumir(v: VinculoChatbot, p: PendenteAgenda) {
    const r=await this.banco.query("UPDATE automacao_infra.chatbot_agenda_lembrete SET consumido_em=now() "+
      "WHERE origem=$1 AND consulta_id=$2 AND janela=24 AND lead_id=$3 AND mensagem_id=$4 AND consumido_em IS NULL",
      [p.origem,p.consultaId,v.leadId,p.mensagemId]);
    return r.rowCount===1;
  }
  async observar(origem:string,v:VinculoChatbot,id:string,inicio:string) {
    await this.banco.query("INSERT INTO automacao_infra.chatbot_agenda_observada "+
      "(origem,consulta_id,lead_id,atendimento_id,agendado_para) VALUES($1,$2,$3,$4,$5) "+
      "ON CONFLICT(origem,consulta_id) DO UPDATE SET agendado_para=$5,atendimento_id=$4 "+
      "WHERE chatbot_agenda_observada.lead_id=$3 AND NOT chatbot_agenda_observada.encerrado",
      [origem,id,v.leadId,v.atendimentoId,inicio]);
  }
  async observadas(origem:string) {
    return (await this.banco.query<{id:string;leadId:string;atendimentoId:string;inicio:Date}>(
      "SELECT consulta_id AS id,lead_id AS \"leadId\",atendimento_id AS \"atendimentoId\",agendado_para AS inicio "+
      "FROM automacao_infra.chatbot_agenda_observada WHERE origem=$1 AND NOT encerrado "+
      "AND agendado_para>=now()-interval '1 day' ORDER BY checado_em LIMIT 20",[origem])).rows;
  }
  async checada(origem:string,id:string,encerrado:boolean) {
    await this.banco.query("UPDATE automacao_infra.chatbot_agenda_observada SET checado_em=now(),encerrado=$3 "+
      "WHERE origem=$1 AND consulta_id=$2",[origem,id,encerrado]);
    if (encerrado) await this.concluirLembrete(origem,id);
  }
  async concluirLembrete(origem:string,id:string) {
    await this.banco.query("UPDATE automacao_infra.chatbot_agenda_lembrete SET consumido_em=now() "+
      "WHERE origem=$1 AND consulta_id=$2 AND consumido_em IS NULL",[origem,id]);
  }
  async encerrarEspera(lead:string) {
    await this.banco.query("UPDATE automacao_infra.chatbot_agenda_lembrete SET consumido_em=now() "+
      "WHERE lead_id=$1 AND consumido_em IS NULL AND agendado_para>now()",[lead]);
  }
  async cursor(tarefa:string) {
    return (await this.banco.query<{apos:string|null}>(
      "SELECT apos FROM automacao_infra.chatbot_agenda_cursor WHERE tarefa=$1",[tarefa])).rows[0]?.apos ?? null;
  }
  async avancar(tarefa:string,apos:string|null) {
    await this.banco.query("INSERT INTO automacao_infra.chatbot_agenda_cursor VALUES($1,$2) "+
      "ON CONFLICT(tarefa) DO UPDATE SET apos=$2",[tarefa,apos]);
  }
}
