import { objeto, textoObrigatorio, type TransporteJson } from "../followup/http.js";
import type { ConfiguracaoProvedor } from "../followup/provedores/contratos.js";
import { numeroNoPublico, type PublicoConversa } from "./publico.js";

export interface ListaConversa {
  texto: string;
  titulo: string;
  botao: string;
  opcoes: ReadonlyArray<{ id:string; titulo:string }>;
}

export interface CanalLista {
  enviar(telefone:string, lista:ListaConversa):Promise<string>;
}

export const LIMITE_TEXTO_LISTA = 1024;

export function canalLista(config:ConfiguracaoProvedor, http:TransporteJson, numeros:PublicoConversa):CanalLista {
  return { async enviar(telefone, lista) {
    if (!numeroNoPublico(numeros,telefone)) throw new Error("NUMERO_NAO_PERMITIDO");
    const { texto, titulo, botao, opcoes } = lista;
    if (!texto.trim() || texto.length>LIMITE_TEXTO_LISTA || !opcoes.length || opcoes.length>10)
      throw new Error("LISTA_INVALIDA");
    const rows = opcoes.map(o=>({id:o.id,title:o.titulo,description:""}));
    if (config.tipo==="meta") {
      const r = objeto(await http.chamar(config.base+"/"+encodeURIComponent(config.numero)+"/messages",
        {Authorization:"Bearer "+config.token},{messaging_product:"whatsapp",to:telefone,type:"interactive",
          interactive:{type:"list",body:{text:texto},action:{button:botao,sections:[{title:titulo,rows}]}}}));
      return textoObrigatorio(objeto(Array.isArray(r.messages)?r.messages[0]:null).id);
    }
    const instancia = encodeURIComponent(config.instancia);
    if (config.tipo==="evolution") {
      const r = objeto(await http.chamar(config.base+"/message/sendList/"+instancia,{apikey:config.token},
        {number:telefone,title:titulo,description:texto,buttonText:botao,footerText:"",
          // Na Evolution, a descricao da opcao e opcional, mas nao pode ser vazia.
          sections:[{title:titulo,rows:rows.map(({id,title})=>({title,rowId:id}))}]}));
      const key = objeto(r.key);
      if (key.fromMe!==true) throw new Error("EVOLUTION_SEM_COMPROVANTE");
      return textoObrigatorio(key.id);
    }
    const r = objeto(await http.chamar(config.base+"/instances/"+instancia+"/token/"+encodeURIComponent(config.token)+"/send-option-list",
      config.clientToken ? {"Client-Token":config.clientToken} : {},
      {phone:telefone,message:texto,optionList:{title:titulo,buttonLabel:botao,options:rows}}));
    return textoObrigatorio(r.messageId);
  }};
}
