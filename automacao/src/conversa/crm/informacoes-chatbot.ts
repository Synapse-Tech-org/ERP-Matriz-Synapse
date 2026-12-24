import { setTimeout as esperar } from "node:timers/promises";
import { FalhaIntegracao, objeto, type TransporteJson } from "../../followup/http.js";

const motivos = new Set(["FUNCIONALIDADE_DESABILITADA","ATENDIMENTO_NAO_TRANSFERIDO","ATENDIMENTO_FINALIZADO"]);
export function causaInformacoesChatbot(dado: unknown) {
  if (dado && typeof dado === "object" && "motivo" in dado &&
      typeof dado.motivo === "string" && motivos.has(dado.motivo)) return dado.motivo;
}

export class CardChatbotCrm {
  constructor(private readonly base: string, private readonly token: string, private readonly http: TransporteJson,
    private readonly pausar: (ms: number) => Promise<void> = esperar) {}

  async registrar(atendimento: string, chaveTransferencia: string, conteudo: string) {
    const rota = this.base + "/internal/v1/atendimentos/" + encodeURIComponent(atendimento) + "/informacoes-do-chatbot";
    const headers = {"X-Synapse-Token":this.token,"Idempotency-Key":chaveTransferencia + ":informacoes"};
    const corpo = {conteudo};
    for (let tentativa = 1; ; tentativa++) {
      let http = 0;
      try {
        const r = objeto(await this.http.chamar(rota,headers,corpo,obs => { http = obs.http; }));
        const ok = http === 200 && r.atendimentoId === atendimento && typeof r.id === "string" && Boolean(r.id) &&
          typeof r.registradoEm === "string" && Number.isFinite(Date.parse(r.registradoEm));
        return {resultado:ok ? "CARD_CHATBOT_REGISTRADO" : "CARD_CHATBOT_FALHA",http,tentativas:tentativa} as const;
      } catch (erro) {
        if (erro instanceof FalhaIntegracao) {
          http = erro.status ?? http;
          if (http === 409 && erro.codigo === "HTTP_409_FUNCIONALIDADE_DESABILITADA")
            return {resultado:"CARD_CHATBOT_DESABILITADO",http,tentativas:tentativa} as const;
          const repetir = http >= 500 || (http === 0 && erro.codigo === "CONEXAO_OU_RESPOSTA_INVALIDA");
          if (repetir && tentativa < 2) {
            await this.pausar(200);
            continue;
          }
        }
        return {resultado:"CARD_CHATBOT_FALHA",http,tentativas:tentativa} as const;
      }
    }
  }
}
