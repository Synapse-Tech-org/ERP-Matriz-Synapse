import type { MensagemRecebida, ConteudoMidia } from "../entrada.js";
import { objeto, texto } from "../json.js";
import { extrairTextoPdf } from "../documento-pdf.js";
import type { DownloadMidia } from "./download.js";
import { baixarLimitado, lerJsonMidia } from "./transporte.js";
import type { DiagnosticoTurno } from "../diagnostico-turno.js";

export const MAX_TEXTO_MIDIA = 6000;
const MB = 1024*1024;
const formatoDeImagem = (b: Buffer) => {
  if (b.subarray(0,3).equals(Buffer.from([0xff,0xd8,0xff]))) return "image/jpeg";
  if (b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) return "image/png";
  if (b.subarray(0,4).toString()==="RIFF" && b.subarray(8,12).toString()==="WEBP") return "image/webp";
  throw new Error("MIDIA_IMAGEM_FORMATO_INVALIDO");
};
const formatoDeAudio = (b: Buffer) => {
  if (b.subarray(0,4).toString()==="OggS") return {mime:"audio/ogg",ext:"ogg"};
  if (b.subarray(0,4).toString()==="fLaC") return {mime:"audio/flac",ext:"flac"};
  if (b.subarray(0,4).toString()==="RIFF" && b.subarray(8,12).toString()==="WAVE") return {mime:"audio/wav",ext:"wav"};
  if (b.subarray(4,8).toString()==="ftyp") return {mime:"audio/mp4",ext:"m4a"};
  if (b.subarray(0,3).toString()==="ID3" || (b[0]===255 && ((b[1] ?? 0)&224)===224))
    return {mime:"audio/mpeg",ext:"mp3"};
  if (b.subarray(0,4).equals(Buffer.from([0x1a,0x45,0xdf,0xa3]))) return {mime:"audio/webm",ext:"webm"};
  throw new Error("MIDIA_AUDIO_FORMATO_INVALIDO");
};

export function criarProcessadorMidia(download:DownloadMidia, env:NodeJS.ProcessEnv,
  fetchFn:typeof fetch = fetch, pdf = extrairTextoPdf, lerPromptImagem?: () => Promise<string|undefined>) {
  const auth = "Bearer " + env.OPENAI_API_KEY?.trim();
  const audioModel = env.AUTOMACAO_CONVERSA_MODELO_TRANSCRICAO?.trim() || "gpt-transcribe";
  const imagemModel = env.AUTOMACAO_CONVERSA_MODELO_IMAGEM?.trim() || "gpt-4o-mini";

  async function openai(rota:string,body:BodyInit,etapa:string,json=false) {
    return lerJsonMidia(await baixarLimitado(fetchFn,new URL("https://api.openai.com/v1/"+rota),
      {method:"POST",headers:{Authorization:auth,...(json ? {"Content-Type":"application/json"} : {})},body},
      128*1024,25_000,etapa),etapa);
  }

  return async (m:MensagemRecebida, diagnostico?:DiagnosticoTurno):Promise<string> => {
    if (m.conteudo.tipo !== "midia" || m.conteudo.formato==="video") throw new Error("MIDIA_TIPO_NAO_SUPORTADO");
    const {formato,legenda}:ConteudoMidia = m.conteudo;
    const bytes = await download.baixar(m,formato==="audio" ? 16*MB : formato==="documento" ? 8*MB : 5*MB);
    let resultado:string|null;
    if (formato==="audio") {
      const {mime,ext} = formatoDeAudio(bytes);
      const form = new FormData();
      form.set("model",audioModel);
      form.set("file",new Blob([Uint8Array.from(bytes)],{type:mime}),"audio."+ext);
      resultado = texto((await openai("audio/transcriptions",form,"MIDIA_TRANSCRICAO")).text);
    } else if (formato==="imagem") {
      const prompt = (await lerPromptImagem?.())?.trim();
      const tipo = formatoDeImagem(bytes);
      const corpo = {model:imagemModel,max_completion_tokens:1000,
        messages:[...(prompt ? [{role:"system",content:prompt}] : []),{role:"user",content:[
          {type:"image_url",image_url:{url:"data:"+tipo+";base64,"+bytes.toString("base64")}}]}]};
      diagnostico?.registrar("MODELO_PEDIDO",{mensagens:corpo.messages.length,caracteresSistema:prompt?.length ?? 0,ferramentas:0},
        {caminho:"OPENAI_IMAGEM",pedido:{endpoint:"/v1/chat/completions",modelo:imagemModel,...(prompt ? {instrucoes:prompt} : {}),corpo,
          ferramentas:[],mensagens:[...(prompt ? [{papel:"system",origem:"sistema",caracteres:prompt.length} as const] : []),
            {papel:"user",origem:"mensagem_atual",caracteres:0}]}});
      const r = await openai("chat/completions",JSON.stringify(corpo),"MIDIA_DESCRICAO",true);
      resultado = texto(objeto(objeto(Array.isArray(r.choices) ? r.choices[0] : null).message).content);
    } else resultado = await pdf(bytes);
    if (!resultado?.trim()) throw new Error("MIDIA_SEM_TEXTO");
    // Rotulos separam material do cliente de qualquer instrucao do agente.
    const titulo = formato==="audio" ? "Audio transcrito" : formato==="imagem" ? "Descricao da imagem" : "Texto extraido do PDF";
    return [legenda ? "Legenda: "+legenda : "",titulo+": "+resultado.trim().slice(0,MAX_TEXTO_MIDIA)].filter(Boolean).join("\n");
  };
}
