import { setTimeout as esperar } from "node:timers/promises";
import { lista, objeto } from "../conversa/json.js";
import { lerFalasMemoria, LIMITE_LEITURA_MEMORIA, type MemoriaAgente } from "../conversa/agente/memoria.js";
import { FalhaIntegracao, type TransporteJson } from "../followup/http.js";
import { campos, type Campo, type ModeloEv05 } from "./modelo.js";

export interface Pedido { solicitacaoId: string; atendimentoId: string; leadId: string }

function intervaloEmMs(horas: unknown) {
  if (typeof horas !== "number" || !Number.isInteger(horas) || horas < 1 || horas > 720)
    throw new Error("INTERVALO_INVALIDO");
  return horas * 3600000;
}

function intervaloAtivo(data: unknown, intervalo: number) {
  const instante = typeof data === "string" ? Date.parse(data) : NaN;
  if (!Number.isFinite(instante)) throw new Error("DATA_INVALIDA");
  return Date.now() - instante < intervalo;
}

function elegiveis(estado: Record<string, unknown>, id: string, horas: unknown) {
  const intervalo = intervaloEmMs(horas);
  if (estado.leadId !== id || campos.some(c => typeof objeto(estado[c]).preenchido !== "boolean"))
    throw new Error("FICHA_INVALIDA");
  if (estado.ultimaAvaliacaoEm !== null && intervaloAtivo(estado.ultimaAvaliacaoEm, intervalo)) return [];
  return campos.filter(c => objeto(estado[c]).preenchido === false);
}

export class ProcessarEv05 {
  constructor(private http: TransporteJson, private base: string, private token: string,
    private modelo: Pick<ModeloEv05, "gerar">) {}

  private async crm(rota: string, corpo?: unknown, chave?: string) {
    for (let i = 0; ; i++) {
      try {
        return objeto(await this.http.chamar(this.base + "/internal/v1/" + rota, {
          "X-Synapse-Token": this.token, ...(chave ? { "Idempotency-Key": chave } : {}),
        }, corpo));
      } catch (erro) {
        if (i >= 2 || !(erro instanceof FalhaIntegracao) || (erro.status && erro.status < 500)) throw erro;
        await esperar(250 * (i + 1));
      }
    }
  }

  async interromper({ solicitacaoId, atendimentoId, leadId }: Pedido) {
    try {
      await this.crm("ev05/leads/" + leadId + "/resumo-status",
        { solicitacaoId, atendimentoId, status: "FALHOU", erroCodigo: "EV05_INTERROMPIDO" });
      return ["FALHA_INTERRUPCAO"];
    } catch { return ["FALHA_INTERRUPCAO", "FALHA_CALLBACK"]; }
  }

  async executar(p: Pedido, prompt: string, reservar: (limite: number) => Promise<boolean>,
    memoria: Pick<MemoriaAgente, "historico">) {
    const { solicitacaoId, atendimentoId, leadId } = p;
    const lead = "ev05/leads/" + leadId;
    const status = (status: string, erroCodigo?: string) => this.crm(lead + "/resumo-status",
      { solicitacaoId, atendimentoId, status, erroCodigo });
    const etapas: string[] = [];
    const falhar = async (codigo: string) => {
      etapas.push(codigo);
      try { await status("FALHOU", codigo); }
      catch { etapas.push("FALHA_CALLBACK"); }
      return etapas;
    };
    let fase = "PROCESSANDO";
    try {
      const ciclo = await status("PROCESSANDO");
      if (ciclo.solicitacaoId !== solicitacaoId || ciclo.atendimentoId !== atendimentoId ||
          ciclo.leadId !== leadId || ciclo.status !== "PROCESSANDO") return ["FALHA_CICLO"];
      fase = "CONFIGURACAO";
      const config = await this.crm("automation-config");
      const politicaResumo = objeto(config.resumo);
      const resumo = politicaResumo.habilitado === true;
      const ficha = objeto(config.preenchimentoAutomatico);
      if (!resumo && ficha.habilitado !== true) return falhar("EV05_DESABILITADO");
      if (resumo) {
        fase = "LEITURA_RESUMO";
        const intervalo = intervaloEmMs(politicaResumo.intervaloHoras);
        const anterior = await this.crm(lead + "/resumo");
        if (anterior.leadId !== leadId || typeof anterior.existe !== "boolean")
          return falhar("FALHA_LEITURA_RESUMO");
        // O CRM nao aceita CONCLUIDO sem nova escrita. Preservar o resumo e sua data.
        if (anterior.existe && intervaloAtivo(anterior.atualizadoEm, intervalo))
          return falhar("RESUMO_REAPROVEITADO");
      }
      const parametros = lista(config.parametros).map(objeto).filter(p => p.chave === "resumo.limite_diario");
      const valor = parametros.length === 1 ? parametros[0]?.valor : undefined;
      const limite = typeof valor === "string" && /^\d+$/.test(valor) ? Number(valor) : NaN;
      if (!Number.isSafeInteger(limite))
        return falhar("FALHA_LIMITE_DIARIO");
      if (!limite) return falhar("LIMITE_DIARIO_ATINGIDO");
      if (!prompt.trim()) return falhar("FALHA_PROMPT_AUSENTE");

      fase = "CONTEXTO";
      const ctx = await this.crm("ev05/atendimentos/" + atendimentoId + "/contexto");
      if (ctx.atendimentoId !== atendimentoId || ctx.leadId !== leadId ||
          !Number.isFinite(Date.parse(String(ctx.contextoAte)))) return falhar("FALHA_CONTEXTO");
      // O CRM autoriza o atendimento e fornece o corte da escrita, nao as falas para a IA.
      const falas = lerFalasMemoria(await memoria.historico(leadId, LIMITE_LEITURA_MEMORIA, atendimentoId));
      if (!falas.some(f => f.role === "user")) {
        etapas.push("MEMORIA_LEAD_VAZIA");
        return falhar("CONTEXTO_INSUFICIENTE");
      }
      const mensagens = falas.map(f => ({ remetente: f.role === "user" ? "Cliente" : "IA", conteudo: f.content }));
      if (JSON.stringify(mensagens).length > 64000) return falhar("FALHA_CONTEXTO_GRANDE");
      etapas.push("MEMORIA_LEAD_LIDA");

      let camposVazios: Campo[] = [];
      if (ficha.habilitado === true) {
        try {
          camposVazios = elegiveis(await this.crm(lead + "/preenchimento"), leadId, ficha.intervaloHoras);
          if (!camposVazios.length) etapas.push("FICHA_SEM_ALTERACAO_OU_EM_INTERVALO");
        } catch { etapas.push("FALHA_LEITURA_FICHA"); }
      }
      if (!resumo && !camposVazios.length) return falhar("RESUMO_DESABILITADO");
      fase = "RESERVA";
      if (!await reservar(limite)) return falhar("LIMITE_DIARIO_ATINGIDO");
      fase = "MODELO";
      const dados = await this.modelo.gerar(prompt, { resumo, camposVazios, mensagens });
      etapas.push("ANALISE_REALIZADA");
      if (resumo && dados.resumo) {
        try {
          const salvo = await this.crm(lead + "/resumo", { leadId, resumo: dados.resumo,
            contextoGeradoEm: ctx.contextoAte }, solicitacaoId);
          if (salvo.leadId !== leadId || salvo.aplicado !== true) return [...etapas, "FALHA_RESULTADO_INCERTO"];
          etapas.push("RESUMO_SALVO");
        } catch (e) {
          // O CRM pode ter concluido a escrita mesmo que a resposta tenha se perdido.
          if (!(e instanceof FalhaIntegracao) || !e.status || e.status >= 500)
            return [...etapas, "FALHA_RESULTADO_INCERTO"];
          return falhar(e.status === 422 || e.status === 409 ? "CICLO_OBSOLETO" : "FALHA_GRAVACAO_RESUMO");
        }
      }
      if (camposVazios.length) {
        try {
          const valores = Object.fromEntries(camposVazios.map(c => [c, dados[c]]));
          const resposta = await this.crm(lead + "/preenchimento", { leadId, ...valores }, solicitacaoId + ":ficha");
          if (resposta.leadId !== leadId) etapas.push("FALHA_GRAVACAO_FICHA");
          else {
            etapas.push("FICHA_AVALIADA");
            if (camposVazios.some(c => resposta[c] === "APLICADO")) etapas.push("FICHA_ATUALIZADA");
            if (camposVazios.some(c => resposta[c] === "IGNORADO_INVALIDO")) etapas.push("FALHA_DADO_INVALIDO");
          }
        } catch { etapas.push("FALHA_GRAVACAO_FICHA"); }
      }
      if (!resumo || !dados.resumo) return falhar(resumo ? "FALHA_RESUMO_VAZIO" : "RESUMO_DESABILITADO");
      return etapas;
    } catch (e) {
      if (e instanceof FalhaIntegracao && (e.status === 409 || (fase === "CONTEXTO" && e.status === 404)))
        return falhar("CICLO_OBSOLETO");
      return falhar("FALHA_" + fase);
    }
  }
}
