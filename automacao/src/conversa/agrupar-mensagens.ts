import { LIMITE_MIDIAS_BUFFER } from "./buffer-redis.js";
import type { MensagemRecebida } from "./entrada.js";
import type { RegistrarDecisaoConversa } from "./decisoes.js";

const LIMITE_CONTEXTO = 24_000;

export async function prepararTextoMidia(m:MensagemRecebida, midia:()=>Promise<string>,
  registrar:RegistrarDecisaoConversa):Promise<string> {
  if (m.conteudo.tipo!=="midia") throw new Error("MIDIA_TIPO_NAO_SUPORTADO");
  try {
    const texto = await midia();
    registrar("MIDIA_PROCESSADA");
    return texto;
  } catch (e) {
    registrar(codigoMidia(e));
    const legenda = m.conteudo.legenda ? "Legenda: "+m.conteudo.legenda+"\n" : "";
    return legenda+"O cliente enviou "+m.conteudo.formato+", mas nao foi possivel ler o conteudo.";
  }
}

export async function agruparMensagens(itens:readonly MensagemRecebida[],
  midia:(m:MensagemRecebida)=>Promise<string>, registrar:RegistrarDecisaoConversa):Promise<MensagemRecebida> {
  const ultima = itens.at(-1);
  if (!ultima) throw new Error("BUFFER_VAZIO");
  const textos:string[] = [];
  let midias = 0;
  for (const m of itens) {
    if (m.conteudo.tipo==="texto") { textos.push(m.conteudo.texto.slice(0,6000)); continue; }
    if (m.conteudo.tipo!=="midia") continue;
    const excedeuLimite = ++midias > LIMITE_MIDIAS_BUFFER;
    if (m.conteudo.textoPreparado !== undefined) {
      textos.push(m.conteudo.textoPreparado);
      continue;
    }
    textos.push(await prepararTextoMidia(m,async () => {
      if (excedeuLimite) throw new Error("MIDIA_LIMITE_POR_LOTE");
      return midia(m);
    },registrar));
  }
  if (!textos.length) throw new Error("BUFFER_SEM_CONTEUDO");
  registrar("BUFFER_LOTE_AGREGADO");
  const texto = textos.join("\n");
  if (texto.length>LIMITE_CONTEXTO) registrar("BUFFER_CONTEXTO_TRUNCADO");
  return {...ultima,conteudo:{tipo:"texto",texto:texto.slice(-LIMITE_CONTEXTO)}};
}

export type CodigoMidia = `MIDIA_${string}` | "PDF_EXCEDE_LIMITE" | "DOCUMENTO_NAO_PDF" |
  "EXTRATOR_PDF_INDISPONIVEL" | "PDF_NAO_EXTRAIDO" | "PDF_SEM_TEXTO";
export function codigoMidia(e:unknown):CodigoMidia {
  const codigo = e instanceof Error ? e.message : "";
  return ehCodigoMidia(codigo) ? codigo : "MIDIA_FALHA_NO_PROCESSAMENTO";
}
export function ehCodigoMidia(codigo:string):codigo is CodigoMidia {
  return /^(?:MIDIA_(?:(?:META_(?:METADATA|DOWNLOAD)|EVOLUTION_DOWNLOAD|Z_API_DOWNLOAD|TRANSCRICAO|DESCRICAO)_(?:HTTP_[1-5][0-9]{2}|TIMEOUT|INDISPONIVEL|RESPOSTA_INVALIDA|VAZIO)|REFERENCIA_INVALIDA|URL_NAO_AUTORIZADA|EXCEDE_LIMITE|EVOLUTION_RESPOSTA_INVALIDA|IMAGEM_FORMATO_INVALIDO|AUDIO_FORMATO_INVALIDO|TIPO_NAO_SUPORTADO|SEM_TEXTO|LIMITE_POR_LOTE|FALHA_NO_PROCESSAMENTO|PROMPT_IMAGEM_NAO_CONFIGURADO|PROCESSADA)|PDF_(?:EXCEDE_LIMITE|NAO_EXTRAIDO|SEM_TEXTO)|DOCUMENTO_NAO_PDF|EXTRATOR_PDF_INDISPONIVEL)$/.test(codigo);
}
