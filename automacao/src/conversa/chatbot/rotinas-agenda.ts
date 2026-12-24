import { createHash } from "node:crypto";
import { setTimeout as esperar } from "node:timers/promises";
import { numeroNoPublico, type PublicoConversa } from "../publico.js";
import { cpfValido, dataLocal, formatarConsulta, normalizar, type AgendaClinica,
  type ConsultaAgenda } from "./agenda.js";
import { mensagem, type CatalogoChatbot, type DadosChatbot, type LeadAgenda } from "./configuracao.js";
import type { CrmChatbot, SaidaChatbot, VinculoChatbot } from "./crm.js";
import type { EstadoPostgresChatbot } from "./estado.js";

const horaMs=3600000;
const nomeServico=(s:string)=>normalizar(s).replace(/\bginecologic[ao]\b/g,"ginecologia").replace(/\bpre[ -]natal\b/g,"prenatal");
export function lembreteElegivel(c:ConsultaAgenda,cfg:CatalogoChatbot,janela:24|72,agora:number) {
  const horas=(Date.parse(c.inicio)-agora)/horaMs;
  return c.status==="marcado" && horas<=janela && horas>=(janela===24 ? 1 : 24) &&
    (janela===24 || horas>24) && cfg.servicos.some(s=>s.procedimento &&
      nomeServico(s.procedimento)===nomeServico(c.procedimento) &&
      s.profissionais.some(p=>p.id===c.profissionalId));
}

const botoes = [{id:"confirmar_presenca",titulo:"Confirmar"},{id:"cancelar_por_ausencia",titulo:"Cancelar"},
  {id:"reagendar_agendamento",titulo:"Reagendar"}];
const vinculo=(l:LeadAgenda):VinculoChatbot=>({...l,status:"EM_IA",ativo:true});
export class RotinasAgenda {
  constructor(private readonly agenda:AgendaClinica, private readonly dados:DadosChatbot,
    private readonly estado:EstadoPostgresChatbot, private readonly crm:CrmChatbot,
    private readonly publico:PublicoConversa, private readonly avisar:(codigo:string)=>void) {}

  async lembretes(janela:24|72) {
    const cfg=await this.dados.catalogo();
    if (cfg.agenda!==normalizar(this.agenda.origem) || !(janela===24 ? cfg.lembrete24h : cfg.lembrete72h)) return;
    const tarefa="lembrete:"+this.agenda.origem+":"+janela;
    const limite=20;
    const pagina=await this.dados.pagina(await this.estado.cursor(tarefa),limite,janela===24);
    const agora=new Date(), fuso=cfg.fuso;
    const de=dataLocal(agora,fuso), ate=dataLocal(new Date(agora.getTime()+janela*horaMs),fuso);
    for (const l of pagina) {
      const cpf=cpfValido(l.cpf);
      if (!cpf || !numeroNoPublico(this.publico,l.telefone)) continue;
      try {
        const consultas=(await this.agenda.consultas(cpf,de,ate)).sort((a,b)=>a.inicio.localeCompare(b.inicio));
        for (const c of consultas) {
          if (!lembreteElegivel(c,cfg,janela,Date.now())) continue;
          const data=formatarConsulta(c.inicio,fuso);
          const valores={...data,nome:l.nome,servico:c.procedimento,medico:c.profissionalNome,
            nome_medico:c.profissionalNome,"dd/mm":data.data.slice(0,5),"hh:mm":data.hora,
            data_semana:data.data.slice(0,5)+" - "+data.dia_semana};
          const texto=mensagem(cfg,janela===24 ? "confirmacao_agendamento_24h" : "lembrete_agendamento_72h",valores);
          const saida:SaidaChatbot=janela===24 ? {texto,opcoes:botoes,botoes:true} : {texto};
          const v=vinculo(l);
          if (!await this.dados.aindaElegivel(l,janela===24)) break;
          if (!await this.estado.reservar(this.agenda.origem,v,c,janela)) continue;
          const chave=tarefa+":"+createHash("sha256").update(c.id).digest("hex");
          // Reserva antes do POST: resultado incerto nao vira segundo envio automatico.
          await this.estado.observar(this.agenda.origem,v,c.id,c.inicio);
          await this.crm.enviar(v,l.telefone,chave,saida,id=>this.estado.comprovante(this.agenda.origem,c,janela,id));
          if (janela===72 && cfg.rodizio72h) {
            const r=await this.crm.encaminhar(v,chave+":rodizio");
            if (r.resultado==="AGUARDANDO" && r.primeiraVez) {
              const k=r.dentroDoExpediente ? "chatbot_transferencia_aguardando_atendente" : "chatbot_transferencia_aguardando_fora_expediente";
              if (cfg.mensagens.has(k)) await this.crm.enviar(v,l.telefone,chave+":aviso-fila",{texto:mensagem(cfg,k)});
            }
          }
          await esperar(1000);
          break;
        }
      } catch { this.avisar("CHATBOT_LEMBRETE_NAO_CONCLUIDO"); }
    }
    await this.estado.avancar(tarefa,pagina.length===limite ? pagina.at(-1)!.leadId : null);
  }

  async reconciliar() {
    const cfg=await this.dados.catalogo();
    if (!cfg.reconciliar || cfg.agenda!==normalizar(this.agenda.origem)) return;
    for (const local of await this.estado.observadas(this.agenda.origem)) {
      try {
        const cpf=cpfValido(await this.dados.cpf(local.leadId) ?? "");
        if (!cpf) { await this.estado.checada(this.agenda.origem,local.id,false); continue; }
        const dia=dataLocal(local.inicio,cfg.fuso);
        const c=(await this.agenda.consultas(cpf,dia,dia)).find(r=>r.id===local.id);
        // Uma ausencia, timeout ou status desconhecido nao prova cancelamento.
        if (c?.status==="cancelado")
          await this.crm.cancelamento(this.agenda.origem,{...local,status:"",ativo:false},c);
        if (c?.status==="confirmado") await this.estado.concluirLembrete(this.agenda.origem,local.id);
        const encerrado=!!c && ["cancelado","encerrado"].includes(c.status);
        await this.estado.checada(this.agenda.origem,local.id,encerrado);
      } catch { this.avisar("CHATBOT_RECONCILIACAO_PENDENTE"); }
    }
  }
}
