import { objeto, textoObrigatorio, type ObservacaoHttp, type TransporteJson } from "../followup/http.js";
import type { ConfiguracaoProvedor } from "../followup/provedores/contratos.js";
import { EnvioEvolution } from "../sistematicas/provedores/evolution.js";
import { EnvioZApi } from "../sistematicas/provedores/z-api.js";

export interface CanalTexto {
  enviar(telefone: string, texto: string, observar?: (evento: ObservacaoHttp) => void,
    opcoes?: { digitando?: boolean }): Promise<string>;
}

export function canalDeConversa(config: ConfiguracaoProvedor, http: TransporteJson,
  publico: {habilitada:boolean; numeros:readonly string[]}): CanalTexto {
  const canal = adaptar(config,http);
  return { async enviar(telefone,texto,observar,opcoes) {
    if (!/^[1-9]\d{7,14}$/.test(telefone) || !texto.trim()) throw new Error("RESPOSTA_INVALIDA");
    if (publico.habilitada && !publico.numeros.includes(telefone)) throw new Error("NUMERO_NAO_PERMITIDO");
    return canal.enviar(telefone,texto,observar,opcoes);
  }};
}

function adaptar(config: ConfiguracaoProvedor,http:TransporteJson): CanalTexto {
  switch (config.tipo) {
    case "evolution": return new EnvioEvolution(config,http);
    case "z-api": {
      const envio = new EnvioZApi(config,http);
      // A Z-API permite no minimo um segundo, no mesmo POST da resposta.
      return { enviar:(telefone,texto,observar,opcoes) => envio.enviarObservado(telefone,texto,observar,opcoes?.digitando ? 1 : undefined) };
    }
    case "meta": return { async enviar(to,body,observar) {
      // Resposta a uma conversa, nao um template de campanha.
      const r = objeto(await http.chamar(config.base+"/"+encodeURIComponent(config.numero)+"/messages",
        {Authorization:"Bearer "+config.token},{messaging_product:"whatsapp",to,type:"text",text:{body}},observar));
      return textoObrigatorio(objeto(Array.isArray(r.messages)?r.messages[0]:null).id);
    }};
  }
}
