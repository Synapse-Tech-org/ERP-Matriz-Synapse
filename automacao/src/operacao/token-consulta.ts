import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const DURACAO_MAXIMA_SEG = 24 * 60 * 60;
const ESCOPO = "synapse:automacao:execucoes:leitura:v1:";
const agoraSegundos = () => Math.floor(Date.now() / 1000);

function assinatura(segredo: string, corpo: string) {
  return createHmac("sha256", segredo).update(ESCOPO + corpo).digest("base64url");
}

export function emitirTokenConsulta(segredo: string, validadeSegundos = 3600, agora = agoraSegundos()) {
  if (segredo.length < 32 || !Number.isSafeInteger(validadeSegundos) || validadeSegundos < 1 || validadeSegundos > DURACAO_MAXIMA_SEG)
    throw new Error("TOKEN_CONSULTA_CONFIGURACAO_INVALIDA");
  const corpo = "v1." + (agora + validadeSegundos) + "." + randomBytes(16).toString("hex");
  return corpo + "." + assinatura(segredo, corpo);
}

export function autorizarTokenConsulta(header: string | undefined, segredo: string, agora = agoraSegundos()) {
  const token = /^Bearer (v1\.(\d{1,12})\.[a-f0-9]{32})\.([A-Za-z0-9_-]{43})$/.exec(header ?? "");
  if (segredo.length < 32 || !token) return false;
  const expira = Number(token[2]);
  if (expira <= agora || expira > agora + DURACAO_MAXIMA_SEG) return false;
  return timingSafeEqual(Buffer.from(token[3]!), Buffer.from(assinatura(segredo, token[1]!)));
}
