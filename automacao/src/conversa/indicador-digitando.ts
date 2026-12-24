import type { TransporteJson } from "../followup/http.js";
import type { ConfiguracaoProvedor } from "../followup/provedores/contratos.js";
import type { MensagemRecebida } from "./entrada.js";

const DURACAO_PRESENCA_EVOLUTION_MS = 3000;

// Z-API so documenta digitacao junto do envio; o adaptador de texto cuida dela.
export function criarIndicadorDigitando(canal: ConfiguracaoProvedor, http: TransporteJson) {
  if (canal.tipo === "z-api") return undefined;
  return async (m: MensagemRecebida) => {
    if (m.provedor !== canal.tipo) return;
    if (canal.tipo === "evolution") {
      if (m.instancia !== canal.instancia || !/^[1-9]\d{7,14}$/.test(m.telefone)) return;
      await http.chamar(canal.base+"/chat/sendPresence/"+encodeURIComponent(canal.instancia),
        {apikey:canal.token}, {number:m.telefone,delay:DURACAO_PRESENCA_EVOLUTION_MS,presence:"composing"});
      return;
    }
    if (m.instancia !== canal.numero || !m.mensagemId.startsWith("wamid.")) return;
    await http.chamar(canal.base+"/"+encodeURIComponent(canal.numero)+"/messages",
      {Authorization:"Bearer "+canal.token}, {
        messaging_product:"whatsapp", status:"read", message_id:m.mensagemId, typing_indicator:{type:"text"},
      });
  };
}
