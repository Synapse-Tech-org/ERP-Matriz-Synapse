import type { ParametrosConversa } from "./comandos.js";

export interface DistribuicaoForaExpediente { avisoFallback: string; avisoSemEquipe: string }

const avisoSemEquipe = "N\u00e3o consegui transferir para o atendente vinculado ou para o setor neste momento.";
const avisoPadrao = avisoSemEquipe + " Escolha um atendente dispon\u00edvel.";

export function lerDistribuicaoForaExpediente(parametros: ParametrosConversa): DistribuicaoForaExpediente | null {
  const texto = parametros.find(p => p.chave === "ia.distribuicao.fora_expediente")?.valor;
  if (texto === undefined || texto === "") return null;
  if (typeof texto !== "string") throw new Error("DISTRIBUICAO_FORA_EXPEDIENTE_INVALIDA");
  let config: { ativa?: unknown; avisoFallback?: unknown };
  try { config = JSON.parse(texto); }
  catch { throw new Error("DISTRIBUICAO_FORA_EXPEDIENTE_INVALIDA"); }
  if (config?.ativa === false) return null;
  if (config?.ativa !== true ||
    (config.avisoFallback !== undefined && (typeof config.avisoFallback !== "string" ||
      !config.avisoFallback.trim() || config.avisoFallback.length > 300)))
    throw new Error("DISTRIBUICAO_FORA_EXPEDIENTE_INVALIDA");
  return { avisoFallback: config.avisoFallback?.trim() ?? avisoPadrao, avisoSemEquipe };
}
