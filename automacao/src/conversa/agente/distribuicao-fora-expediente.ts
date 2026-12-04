import type { ParametrosConversa } from "./comandos.js";

interface SetorConfigurado { id: string; termos: string[] }
interface DistribuicaoForaExpediente { setores: SetorConfigurado[]; avisoFallback: string; avisoSemEquipe: string }

const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const avisoSemEquipe = "N\u00e3o consegui transferir para o atendente vinculado ou para o setor neste momento.";
const avisoPadrao = avisoSemEquipe + " Escolha um atendente dispon\u00edvel.";
const normalizar = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function lerDistribuicaoForaExpediente(parametros: ParametrosConversa): DistribuicaoForaExpediente | null {
  const texto = parametros.find(p => p.chave === "ia.distribuicao.fora_expediente")?.valor;
  if (texto === undefined || texto === "") return null;
  if (typeof texto !== "string") throw new Error("DISTRIBUICAO_FORA_EXPEDIENTE_INVALIDA");
  let config: { ativa?: unknown; setores?: unknown; avisoFallback?: unknown };
  try { config = JSON.parse(texto); }
  catch { throw new Error("DISTRIBUICAO_FORA_EXPEDIENTE_INVALIDA"); }
  if (config?.ativa === false) return null;
  if (config?.ativa !== true || !Array.isArray(config.setores) ||
    !config.setores.every(s => typeof s?.id === "string" && uuid.test(s.id) &&
      Array.isArray(s.termos) && s.termos.every((t: unknown) => typeof t === "string" && normalizar(t))) ||
    (config.avisoFallback !== undefined && (typeof config.avisoFallback !== "string" ||
      !config.avisoFallback.trim() || config.avisoFallback.length > 300)))
    throw new Error("DISTRIBUICAO_FORA_EXPEDIENTE_INVALIDA");
  return { setores: config.setores, avisoFallback: config.avisoFallback?.trim() ?? avisoPadrao, avisoSemEquipe };
}

export function identificarSetor(mensagem: string, config: DistribuicaoForaExpediente) {
  const texto = " " + normalizar(mensagem) + " ";
  const candidatos = new Set(config.setores.filter(s =>
    s.termos.some(t => texto.includes(" " + normalizar(t) + " "))).map(s => s.id));
  // Sem um setor inequivoco, nao acione o rodizio global por engano.
  return candidatos.size === 1 ? [...candidatos][0] : undefined;
}
