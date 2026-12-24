import type { ProvedorFollowup } from "../../followup/contratos.js";
import { objeto, type TransporteJson } from "../../followup/http.js";
import { ConteudoAgenteCrm } from "../crm/conteudo-agente.js";
import { DistribuicaoCrm } from "../crm/distribuicao.js";
import type { CanalTexto } from "../envio-texto.js";
import type { MensagemRecebida } from "../entrada.js";
import type { RegistrarDecisaoConversa } from "../decisoes.js";
import { prepararMensagemSistema } from "../mensagens-sistema.js";
import { diagnosticarHttp, diagnosticoEnvioConversa } from "../diagnostico-http.js";
import { decidirAvaliacao, PREFIXO_AVALIACAO } from "./avaliacao.js";
import type { PendenciasAvaliacaoPostgres } from "./pendencia-avaliacao.js";
import { numeroNoPublico, type PublicoConversa } from "../publico.js";

export interface FinalizacaoAvaliavel {
  eventoId: string; atendimentoId: string; leadId: string; atendenteId: string; telefone: string;
}
const uuid = (valor: unknown): valor is string =>
  typeof valor === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(valor);

export function finalizacaoAvaliavel(payload: unknown): FinalizacaoAvaliavel | null {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const p = objeto(payload);
  if (p.operacao !== "FINALIZAR_INDIVIDUAL" || p.finalizacao_em_massa !== false ||
      p.status_finalizacao !== "FINALIZADO" || !uuid(p.evento_id) || !uuid(p.atendimento_id) ||
      !uuid(p.lead_id) || !uuid(p.atendente_id) || typeof p.wa_id !== "string" ||
      !/^[1-9][0-9]{9,14}$/.test(p.wa_id)) return null;
  return { eventoId:p.evento_id, atendimentoId:p.atendimento_id, leadId:p.lead_id,
    atendenteId:p.atendente_id, telefone:p.wa_id };
}

const notas = [{chave:"ruim", nota:2, comentario:"Ruim"}, {chave:"bom", nota:7, comentario:"Bom"},
  {chave:"otimo", nota:10, comentario:"\u00d3timo"}] as const;
const encerramentoSemNota = "Obrigado pelo retorno. Ficamos \u00e0 disposi\u00e7\u00e3o.";
type Pendencias = Pick<PendenciasAvaliacaoPostgres,"reservar"|"abrir"|"vigente"|"reivindicar"|"resolver">;

export class FluxoAvaliacao {
  private readonly catalogo: ConteudoAgenteCrm;
  private readonly config: DistribuicaoCrm;
  constructor(private readonly deps: {
    base:string; token:string; http:TransporteJson; pendencias:Pendencias;
    canal: { provedor:string; instancia:string; texto:CanalTexto; botoes:ProvedorFollowup };
    publico: PublicoConversa; agora: () => Date;
  }) {
    this.catalogo = new ConteudoAgenteCrm(deps.http,deps.base,deps.token);
    this.config = new DistribuicaoCrm(deps.http,deps.base,deps.token);
  }

  private chamar(caminho: string, body: unknown) {
    return this.deps.http.chamar(this.deps.base + "/internal/v1" + caminho,
      {"X-Synapse-Token":this.deps.token},body);
  }

  async convidar(evento: FinalizacaoAvaliavel, registrar: RegistrarDecisaoConversa) {
    const { pendencias, canal } = this.deps;
    if (!numeroNoPublico(this.deps.publico,evento.telefone)) return "AVALIACAO_FORA_DO_PUBLICO";
    const config = await this.config.listarParametros();
    if (!config.some(p => p.chave === "avaliacao_atendimento.habilitada" && p.valor === "true"))
      return "AVALIACAO_DESABILITADA";
    // Sem uma mensagem ativa no CRM nao ha convite. O formato atual e o EV-08 de tres botoes.
    const mensagem = await prepararMensagemSistema(this.catalogo,"PEDIDO_DE_AVALIACAO",{});
    if (!mensagem) return "AVALIACAO_CONVITE_NAO_CONFIGURADO";
    const opcoes = notas.map(({chave,nota,comentario}) =>
      ({id:PREFIXO_AVALIACAO + chave + ":" + evento.eventoId, nota, comentario}));
    const botoes = opcoes.map(o => ({id:o.id,titulo:o.comentario}));
    const pedido = {telefone:evento.telefone,texto:mensagem.texto,botoes};
    canal.botoes.validar(pedido);
    if (!await pendencias.reservar(evento.atendimentoId)) return "AVALIACAO_JA_TRATADA_OU_SUPRIMIDA";
    const chave = "avaliacao:" + evento.atendimentoId;
    const reserva = objeto(await diagnosticarHttp("CRM_RESERVA_ENVIO", () =>
      this.chamar("/leads/" + evento.leadId + "/envios-proativos/reservas",
        {tipo:"AVALIACAO",ocorrencia:evento.atendimentoId,chave,execucaoId:"ia_" + evento.eventoId})));
    if (reserva.podeEnviar !== true) return "AVALIACAO_RESERVA_NAO_CONCEDIDA";
    let wamid: string;
    try { wamid = await canal.botoes.enviar(pedido); }
    catch (e) { throw diagnosticoEnvioConversa("BOTOES",e); }
    registrar("ENVIO_ACEITO_PELO_PROVEDOR");
    await pendencias.abrir({provedor:canal.provedor,instancia:canal.instancia,
      iniciadoEm:this.deps.agora().toISOString(),telefone:evento.telefone,atendimentoId:evento.atendimentoId,
      atendenteId:evento.atendenteId,mensagemOriginalId:wamid,opcoes});
    registrar("AVALIACAO_PENDENCIA_ABERTA");
    await this.registrarSaida(evento.atendimentoId,wamid,mensagem.texto,chave,"ia_" + evento.eventoId,botoes);
    registrar("REGISTRO_CONCLUIDO_NO_CRM");
    return "AVALIACAO_CONVITE_ENVIADO";
  }

  private async registrarSaida(id:string, wamid:string, conteudo:string, chave:string, execucao:string,
    botoes?: {id:string;titulo:string}[]) {
    try {
      await this.chamar("/atendimentos/" + id + "/mensagens-enviadas",{
        wamid,conteudo,chaveDeEnvio:chave,tipo:botoes ? "BOTOES" : "TEXTO",
        ...(botoes ? {opcoes:JSON.stringify(botoes)} : {}),
        origemTipo:"AVALIACAO",origemExecucaoId:execucao,
      });
    } catch { throw new Error("ENVIADO_REGISTRO_CRM_PENDENTE"); }
  }

  async responder(execucao:string, m:MensagemRecebida, registrar?:RegistrarDecisaoConversa) {
    const cliqueAvaliacao = m.conteudo.tipo === "clique" && m.conteudo.opcaoId.startsWith(PREFIXO_AVALIACAO);
    if (m.conteudo.tipo !== "texto" && !cliqueAvaliacao) return null;
    const agora = this.deps.agora();
    const pendente = await this.deps.pendencias.vigente(m,agora);
    const decisao = decidirAvaliacao(m,pendente,agora);
    if (!pendente || decisao.tipo === "nao_aplicavel" || decisao.tipo === "clique_nao_reconhecido")
      return cliqueAvaliacao ? "AVALIACAO_SEM_PENDENCIA_OU_OPCAO_INVALIDA" : null;
    const id = pendente.atendimentoId;
    if (!await this.deps.pendencias.reivindicar(id)) return "AVALIACAO_JA_PROCESSADA";
    if (decisao.tipo === "registrar_nota") {
      try {
        await diagnosticarHttp("CRM_AVALIACAO_NOTA", () =>
          this.chamar("/atendimentos/" + id + "/avaliacao",{nota:decisao.nota,comentario:decisao.comentario}));
      } catch (e) {
        // O CRM torna a mesma nota idempotente e recusa uma nota diferente.
        await this.deps.pendencias.resolver(id,false);
        throw e;
      }
      registrar?.("AVALIACAO_NOTA_REGISTRADA");
    }
    // Fechar antes do agradecimento: uma segunda resposta nao repete o envio.
    await this.deps.pendencias.resolver(id,true);
    registrar?.("AVALIACAO_PENDENCIA_ENCERRADA");
    const temNota = decisao.tipo === "registrar_nota";
    const texto = decisao.tipo === "registrar_nota"
      ? (await prepararMensagemSistema(this.catalogo,"AGRADECIMENTO_PELA_AVALIACAO",
          {nota:String(decisao.nota),nome:m.nomeContato ?? "cliente"}))?.texto
      : encerramentoSemNota;
    if (texto) {
      let wamid:string;
      try { wamid = await this.deps.canal.texto.enviar(m.telefone,texto); }
      catch (erro) { throw diagnosticoEnvioConversa("TEXTO",erro); }
      registrar?.("ENVIO_ACEITO_PELO_PROVEDOR");
      await this.registrarSaida(id,wamid,texto,"avaliacao:" + id + ":resposta","ia_" + execucao);
      registrar?.("REGISTRO_CONCLUIDO_NO_CRM");
    }
    return temNota ? "AVALIACAO_NOTA_REGISTRADA" : "AVALIACAO_ENCERRADA_SEM_NOTA";
  }
}
