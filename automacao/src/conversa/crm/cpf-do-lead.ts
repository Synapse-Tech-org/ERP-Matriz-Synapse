import { objeto, type TransporteJson } from "../../followup/http.js";

export class CpfDoLeadCrm {
  constructor(private readonly base: string, private readonly token: string, private readonly http: TransporteJson) {}

  async registrar(leadId: string, chaveTransferencia: string, cpf: string) {
    const rota = this.base + "/internal/v1/ev05/leads/" + encodeURIComponent(leadId) + "/preenchimento";
    const headers = {"X-Synapse-Token":this.token};
    const atual = objeto(await this.http.chamar(rota,headers));
    if (atual.leadId !== leadId || typeof objeto(atual.cpf).preenchido !== "boolean")
      throw new Error("CPF_LEAD_CONTRATO_INVALIDO");
    if (objeto(atual.cpf).preenchido === true) return "CPF_LEAD_JA_PREENCHIDO";
    // O CRM protege a gravacao contra uma edicao concorrente da ficha.
    const gravado = objeto(await this.http.chamar(rota,
      {...headers,"Idempotency-Key":chaveTransferencia+":cpf-lead"}, {leadId,cpf}));
    if (gravado.leadId === leadId) {
      if (gravado.cpf === "APLICADO") return "CPF_LEAD_GRAVADO";
      if (gravado.cpf === "IGNORADO_JA_PREENCHIDO") return "CPF_LEAD_JA_PREENCHIDO";
    }
    throw new Error("CPF_LEAD_NAO_CONFIRMADO");
  }
}
