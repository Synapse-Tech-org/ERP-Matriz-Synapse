import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const DURACAO_MAXIMA_SEG = 24 * 60 * 60;
const EXECUCOES = "synapse:automacao:execucoes:leitura:v1:";
const CONFIGURACAO_DISBREL = "synapse:automacao:configuracao:disbrel:leitura:v1:";
const agoraSegundos = () => Math.floor(Date.now() / 1000);

function assinatura(escopo: string, segredo: string, corpo: string) {
  return createHmac("sha256", segredo).update(escopo + corpo).digest("base64url");
}

function emitir(escopo: string, segredo: string, validadeSegundos: number, agora: number) {
  if (segredo.length < 32 || !Number.isSafeInteger(validadeSegundos) || validadeSegundos < 1 || validadeSegundos > DURACAO_MAXIMA_SEG)
    throw new Error("TOKEN_CONSULTA_CONFIGURACAO_INVALIDA");
  const corpo = "v1." + (agora + validadeSegundos) + "." + randomBytes(16).toString("hex");
  return corpo + "." + assinatura(escopo, segredo, corpo);
}

function autorizar(escopo: string, header: string | undefined, segredo: string, agora: number) {
  const token = /^Bearer (v1\.(\d{1,12})\.[a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/.exec(header ?? "");
  if (segredo.length < 32 || !token) return false;
  const expira = Number(token[2]);
  if (expira <= agora || expira > agora + DURACAO_MAXIMA_SEG) return false;
  return timingSafeEqual(Buffer.from(token[3]!), Buffer.from(assinatura(escopo, segredo, token[1]!)));
}

export function emitirTokenConsulta(segredo: string, validadeSegundos = 3600, agora = agoraSegundos()) {
  return emitir(EXECUCOES, segredo, validadeSegundos, agora);
}

export function autorizarTokenConsulta(header: string | undefined, segredo: string, agora = agoraSegundos()) {
  return autorizar(EXECUCOES, header, segredo, agora);
}

export function emitirTokenConsultaConfiguracaoDisbrel(segredo: string, validadeSegundos = 3600, agora = agoraSegundos()) {
  return emitir(CONFIGURACAO_DISBREL, segredo, validadeSegundos, agora);
}

export function autorizarTokenConsultaConfiguracaoDisbrel(header: string | undefined, segredo: string, agora = agoraSegundos()) {
  return autorizar(CONFIGURACAO_DISBREL, header, segredo, agora);
}
