import { objeto, textoObrigatorio, type ObservacaoHttp, type TransporteJson } from "../../followup/http.js";
import type { ConfiguracaoZApi } from "../../followup/provedores/contratos.js";
import type { CanalSistematico } from "../canal.js";

export class EnvioZApi implements CanalSistematico {
  constructor(private config: ConfiguracaoZApi, private http: TransporteJson) {}
  enviar(phone: string, message: string): Promise<string> {
    return this.enviarObservado(phone,message);
  }
  async enviarObservado(phone: string, message: string, observar?: (evento: ObservacaoHttp) => void, delayTyping?: number): Promise<string> {
    const url = this.config.base + "/instances/" + encodeURIComponent(this.config.instancia) + "/token/" + encodeURIComponent(this.config.token) + "/send-text";
    const r = objeto(await this.http.chamar(url, this.config.clientToken ? { "Client-Token": this.config.clientToken } : {},
      { phone, message, ...(delayTyping !== undefined ? { delayTyping } : {}) }, observar));
    return textoObrigatorio(r.messageId);
  }
}
