import { setTimeout as esperar } from "node:timers/promises";
import { FalhaIntegracao, HttpJson, objeto, textoObrigatorio } from "../../followup/http.js";
import type { ProvedorFollowup } from "../../followup/contratos.js";
import { idEntradaCrm } from "../agente/turno-webhook.js";
import { TransferenciaCrm } from "../crm/atendimento.js";
import type { CanalLista } from "../envio-lista.js";
import type { CanalTexto } from "../envio-texto.js";
import type { MensagemRecebida } from "../entrada.js";
import type { OpcaoChatbot, ServicoChatbot } from "./configuracao.js";
import type { ConsultaAgenda } from "./agenda.js";

export type VinculoChatbot = {leadId:string; atendimentoId:string; status:string; ativo:boolean};
export type SaidaChatbot = {texto:string; opcoes?:readonly OpcaoChatbot[]; botoes?:true; botao?:string};
export class CrmChatbot {
  private readonly http = new HttpJson(10000);
  private readonly patch = new HttpJson(10000,(url,opcoes)=>fetch(url,{...opcoes,method:"PATCH"}));
  private readonly transferencia: TransferenciaCrm;
  constructor(private readonly base:string, private readonly token:string, private readonly canal:{
    texto:CanalTexto; listas:CanalLista; botoes:ProvedorFollowup;
  }) { this.transferencia=new TransferenciaCrm(base,token,this.http); }

  private chamar(rota:string, corpo?:unknown, chave?:string) {
    return this.http.chamar(this.base+"/internal/v1"+rota,{"X-Synapse-Token":this.token,
      ...(chave ? {"Idempotency-Key":chave} : {})},corpo);
  }
  async vinculo(m: MensagemRecebida, aguardar=false): Promise<VinculoChatbot> {
    const rota = "/mensagens-recebidas/atendimento?idExterno="+encodeURIComponent(idEntradaCrm(m));
    for (let i=0;;i++) {
      try {
        const r=objeto(await this.chamar(rota));
        return {leadId:textoObrigatorio(r.leadId),atendimentoId:textoObrigatorio(r.atendimentoId),
          status:textoObrigatorio(r.status),ativo:r.ativo===true};
      } catch (e) {
        if (!aguardar || i===2 || !(e instanceof FalhaIntegracao) || e.status!==404) throw e;
        await esperar(2000);
      }
    }
  }
  async reset(v: VinculoChatbot, chave: string) {
    const r=objeto(await this.patch.chamar(this.base+"/internal/v1/atendimentos/"+v.atendimentoId+"/modo-ia",
      {"X-Synapse-Token":this.token,"Idempotency-Key":chave},{}));
    if (r.status!=="EM_IA" || r.atendimentoId!==v.atendimentoId) throw new Error("CHATBOT_RESET_NAO_CONFIRMADO");
  }
  finalizar(v: VinculoChatbot, chave: string) {
    return this.transferencia.finalizar(v.atendimentoId,v.leadId,chave);
  }
  async encaminhar(v: VinculoChatbot, chave: string, s?: Pick<ServicoChatbot,"atendenteId"|"setorId">) {
    try {
      const r=await this.transferencia.transferir(v.atendimentoId,s?.atendenteId ?? null,chave,s?.setorId,true);
      return {resultado:"TRANSFERIDO",...r} as const;
    } catch (e) {
      if (!(e instanceof FalhaIntegracao) || e.status!==409 || !e.codigo.startsWith("HTTP_409_SEM_ATENDENTE_")) throw e;
      const cfg=objeto(await this.chamar("/automation-config"));
      const fila=Array.isArray(cfg.parametros) && cfg.parametros.some(p=>objeto(p).chave==="ia.distribuicao.fila_aguardando_humano" &&
        objeto(p).valor==="true");
      if (!fila || e.codigo!=="HTTP_409_SEM_ATENDENTE_ONLINE") return {resultado:"INDISPONIVEL"} as const;
      return this.transferencia.aguardar(v.atendimentoId,chave+":fila",s?.setorId);
    }
  }
  async enviar(v: VinculoChatbot, telefone:string, chave:string, saida:SaidaChatbot,
    aposAceite?: (id:string)=>Promise<void>) {
    const rota="/atendimentos/"+v.atendimentoId;
    const reserva=objeto(await this.chamar(rota+"/envios-automacao/reservas",{chave}));
    if (reserva.novaReserva!==true || reserva.atendimentoId!==v.atendimentoId || reserva.chave!==chave)
      throw new Error("CHATBOT_ENVIO_SEM_RESERVA");
    const {texto,opcoes,botoes}=saida;
    const tipo=opcoes ? (botoes ? "BOTOES" : "LISTA") : "TEXTO";
    let wamid:string;
    if (opcoes && botoes) {
      const pedido={telefone,texto,botoes:[...opcoes]};
      this.canal.botoes.validar(pedido);
      wamid=await this.canal.botoes.enviar(pedido);
    } else if (opcoes) {
      wamid=await this.canal.listas.enviar(telefone,{texto,titulo:saida.botao ?? "",botao:saida.botao ?? "",opcoes});
    } else wamid=await this.canal.texto.enviar(telefone,texto);
    await aposAceite?.(wamid);
    const registro=objeto(await this.chamar(rota+"/mensagens-enviadas",{wamid,tipo,conteudo:texto,
      chaveDeEnvio:chave,origemTipo:"RESPOSTA_IA",...(opcoes ? {opcoes:JSON.stringify(opcoes)} : {})}));
    if (!registro.mensagemId) throw new Error("CHATBOT_ENVIO_SEM_REGISTRO_CRM");
    return wamid;
  }
  async cancelamento(origem: string, v: VinculoChatbot, consulta: ConsultaAgenda) {
    const evento="cancelamento:"+consulta.id;
    await this.chamar("/cancelamentos",{origem,eventoExternoId:evento,agendamentoExternoId:consulta.id,
      leadId:v.leadId,atendimentoId:v.atendimentoId,agendadoPara:consulta.inicio,
      ...(consulta.canceladoEm ? {canceladoEm:consulta.canceladoEm} : {}),
      ...(consulta.profissionalNome ? {profissionalNome:consulta.profissionalNome} : {}),
      ...(consulta.procedimento ? {tipoAgendamento:consulta.procedimento} : {})},origem+":"+evento);
  }
}
