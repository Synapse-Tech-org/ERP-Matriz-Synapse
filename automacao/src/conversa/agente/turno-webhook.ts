import { createHash } from "node:crypto";
import { setTimeout as esperar } from "node:timers/promises";
import { FalhaIntegracao, objeto, textoObrigatorio, type TransporteJson } from "../../followup/http.js";
import type { CanalTexto } from "../envio-texto.js";
import type { MensagemRecebida } from "../entrada.js";
import type { MemoriaAgente } from "./memoria.js";
import { criarAtendimentoCrm } from "./atendimento-crm.js";

type DepsAgente = Parameters<typeof criarAtendimentoCrm>[2];
interface Recursos {
  http: TransporteJson;
  agente: DepsAgente;
  memoria: Pick<MemoriaAgente, "historico" | "registrarTurno">;
  modelo: string;
}

// Mesmo contrato de IdentidadeDeMensagemDoCanal.chaveInterna() do CRM.
// O WAMID da Meta ja e a chave de busca; nos outros canais o ID so vale na instancia.
export function idEntradaCrm(m: MensagemRecebida): string {
  if (m.provedor === "meta") return m.mensagemId;
  if (m.provedor !== "z-api" && m.provedor !== "evolution") throw new Error("CANAL_DESCONHECIDO");
  const chave = [m.provedor, m.instancia, "WHATSAPP", m.mensagemId].join("\0");
  return "canal:" + createHash("sha256").update(chave).digest("hex");
}

export function criarTurnoWebhook(env: NodeJS.ProcessEnv, recursos: Recursos) {
  const { http, agente, memoria, modelo } = recursos;
  const base = (env.AUTOMACAO_CRM_URL || "http://synapse-backend-internal:8080").replace(/\/$/, "");
  const headers = { "X-Synapse-Token": textoObrigatorio(env.SYNAPSE_TOKEN_INTERNO) };
  return async (id: string, m: MensagemRecebida) => {
    if (m.conteudo.tipo !== "texto") return "CONTEUDO_NAO_SUPORTADO";
    if (m.conteudo.texto.trim().startsWith("#")) return "COMANDO_FORA_DO_PILOTO";
    const rota = base + "/internal/v1/mensagens-recebidas/atendimento?idExterno=" + encodeURIComponent(idEntradaCrm(m));
    const resolver = async () => objeto(await http.chamar(rota, headers));
    // O repasse pode chegar antes de o CRM terminar de registrar a entrada.
    let vinculo;
    for (let tentativa = 1; ; tentativa++) {
      try { vinculo = await resolver(); break; }
      catch (e) {
        if (!(e instanceof FalhaIntegracao && e.status === 404 && tentativa < 3)) throw e;
        await esperar(2000);
      }
    }
    if (vinculo.ativo !== true || vinculo.status !== "EM_IA") return "ATENDIMENTO_FORA_DA_IA";
    const atendimento = textoObrigatorio(vinculo.atendimentoId);
    const prefixo = base + "/internal/v1/atendimentos/" + encodeURIComponent(atendimento);
    const chave = "conversa:" + id;
    const canal: CanalTexto = { enviar: async (telefone, texto) => {
      // A equipe pode assumir a conversa enquanto o modelo responde.
      const atual = await resolver();
      if (atual.atendimentoId !== atendimento || atual.status !== "EM_IA" || atual.ativo !== true)
        throw new Error("ATENDIMENTO_MUDOU");
      const reserva = objeto(await http.chamar(prefixo + "/envios-automacao/reservas", headers, { chave }));
      if (reserva.novaReserva !== true || reserva.atendimentoId !== atendimento || reserva.chave !== chave)
        throw new Error("RESERVA_NAO_CONCEDIDA");
      let wamid;
      try { wamid = await agente.canal.enviar(telefone, texto); }
      catch { throw new Error("ENVIO_SEM_COMPROVANTE"); }
      try {
        await http.chamar(prefixo + "/mensagens-enviadas", headers, {
          wamid, tipo: "TEXTO", conteudo: texto, chaveDeEnvio: chave,
          origemTipo: "RESPOSTA_IA", origemExecucaoId: "ia_" + id,
        });
      } catch { throw new Error("ENVIADO_REGISTRO_CRM_PENDENTE"); }
      return wamid;
    } };
    const historico = await memoria.historico(atendimento, 100);
    const executor = criarAtendimentoCrm(env, http, { ...agente, canal });
    const resposta = await executor.responder({ modeloRouter: modelo, modeloInstitucional: modelo, modeloTriagem: modelo }, {
      telefone: m.telefone, mensagem: m.conteudo.texto, historico,
      // Esta entrada e uma nova fala do cliente, interrompendo a sequencia da IA.
      primeiraMensagem: historico.length === 0, respostasSeguidas: 0,
      contexto: { data_hora_atual: new Date().toISOString(), atendente_escolhido: null,
        faq_horario: null, instrucao_operacional_transferencia: "" },
    });
    if ("motivo" in resposta && resposta.motivo) return resposta.motivo;
    if (!("texto" in resposta)) throw new Error("RESPOSTA_AUSENTE");
    try { await memoria.registrarTurno(atendimento, m.conteudo.texto, resposta.texto); }
    catch { throw new Error("ENVIADO_MEMORIA_PENDENTE"); }
    return "ENVIADO_E_REGISTRADO";
  };
}
