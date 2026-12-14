import type { ConfiguracaoProvedor } from "../../followup/provedores/contratos.js";
import type { MensagemRecebida } from "../entrada.js";
import { baixarLimitado, lerJsonMidia } from "./transporte.js";
import { clienteMidiaPublica, resolverMidiaPublica } from "./https-publico.js";

export interface DownloadMidia {
  baixar(m:MensagemRecebida,limite:number):Promise<Buffer>;
}

const timeout = 12_000;
function urlAutorizada(valor:unknown, permitir:(host:string)=>boolean): URL {
  let url:URL;
  try { url = new URL(typeof valor === "string" ? valor : ""); }
  catch { throw new Error("MIDIA_URL_NAO_AUTORIZADA"); }
  if (url.protocol!=="https:" || url.port || url.username || url.password || url.hash || !permitir(url.hostname))
    throw new Error("MIDIA_URL_NAO_AUTORIZADA");
  return url;
}

export function criarDownloadMidia(canal:ConfiguracaoProvedor, hostsZApi:ReadonlySet<string>,
  fetchFn:typeof fetch = fetch, midiaPublica = false,
  redePublica = { resolver:resolverMidiaPublica, cliente:clienteMidiaPublica }): DownloadMidia {
  return { async baixar(m,limite) {
    const midia = m.conteudo.tipo === "midia" ? m.conteudo.referencia : undefined;
    const instancia = canal.tipo==="meta" ? canal.numero : canal.instancia;
    if (!midia || midia.tipo!==canal.tipo || m.provedor!==canal.tipo || m.instancia!==instancia)
      throw new Error("MIDIA_REFERENCIA_INVALIDA");

    if (midia.tipo==="meta" && canal.tipo==="meta") {
      if (!/^\d{1,40}$/.test(midia.id)) throw new Error("MIDIA_REFERENCIA_INVALIDA");
      const headers = {Authorization:"Bearer "+canal.token};
      const dados = lerJsonMidia(await baixarLimitado(fetchFn,
        new URL(canal.base + "/" + midia.id),{headers},65536,timeout,"MIDIA_META_METADATA"),"MIDIA_META_METADATA");
      const url = urlAutorizada(dados.url,host => host==="lookaside.fbsbx.com" || host.endsWith(".fbcdn.net"));
      return baixarLimitado(fetchFn,url,{headers},limite,timeout,"MIDIA_META_DOWNLOAD");
    }

    if (midia.tipo==="evolution" && canal.tipo==="evolution") {
      const jid = midia.jid.endsWith("@lid") ? midia.jidAlternativo : midia.jid;
      if (jid!==m.telefone+"@s.whatsapp.net" || !m.mensagemId || m.mensagemId.length>256)
        throw new Error("MIDIA_REFERENCIA_INVALIDA");
      const chave = {id:m.mensagemId,fromMe:false,remoteJid:midia.jid,
        ...(midia.jidAlternativo ? {remoteJidAlt:midia.jidAlternativo} : {})};
      const bytes = await baixarLimitado(fetchFn,new URL(canal.base+"/chat/getBase64FromMediaMessage/"+
        encodeURIComponent(canal.instancia)),{method:"POST",headers:{apikey:canal.token,"Content-Type":"application/json"},
        body:JSON.stringify({message:{key:chave},convertToMp4:false})},
      Math.ceil(limite/3)*4 + 65_536,timeout,"MIDIA_EVOLUTION_DOWNLOAD");
      const base64 = lerJsonMidia(bytes,"MIDIA_EVOLUTION_DOWNLOAD").base64;
      if (typeof base64!=="string" || !base64 || base64.length%4!==0 || !/^[a-z0-9+/]+={0,2}$/i.test(base64))
        throw new Error("MIDIA_EVOLUTION_RESPOSTA_INVALIDA");
      const arquivo = Buffer.from(base64,"base64");
      if (arquivo.length > limite) throw new Error("MIDIA_EXCEDE_LIMITE");
      return arquivo;
    }

    if (midia.tipo==="z-api" && canal.tipo==="z-api") {
      // Nao encaminhar chaves da Z-API a um dominio informado no callback.
      if (midiaPublica) {
        const url = urlAutorizada(midia.url,()=>true);
        let temporizador: ReturnType<typeof setTimeout> | undefined;
        const ip = await Promise.race([redePublica.resolver(url),new Promise<never>((_resolve,rejeitar) => {
          temporizador = setTimeout(() => rejeitar(new Error("MIDIA_Z_API_DOWNLOAD_TIMEOUT")),3000);
        })]).catch((erro:unknown) => {
          if (erro instanceof Error && ["MIDIA_URL_NAO_AUTORIZADA","MIDIA_Z_API_DOWNLOAD_TIMEOUT"].includes(erro.message)) throw erro;
          throw new Error("MIDIA_Z_API_DOWNLOAD_INDISPONIVEL");
        }).finally(() => clearTimeout(temporizador));
        return baixarLimitado(redePublica.cliente(url,ip),url,{},limite,timeout,"MIDIA_Z_API_DOWNLOAD");
      }
      const url = urlAutorizada(midia.url,host=>hostsZApi.has(host));
      return baixarLimitado(fetchFn,url,{},limite,timeout,"MIDIA_Z_API_DOWNLOAD");
    }
    throw new Error("MIDIA_REFERENCIA_INVALIDA");
  }};
}
