import { codigoHttpSeguro } from "../followup/causas-http.js";
import { FalhaIntegracao } from "../followup/http.js";

const etapas = [
  "OPENAI_ROUTER", "OPENAI_INSTITUCIONAL", "OPENAI_TRIAGEM", "CRM_BUSCA_ATENDIMENTO",
  "CRM_FAQ", "CRM_MENSAGENS_SISTEMA", "CRM_EQUIPE", "CRM_CONFIGURACAO", "CRM_RESERVA_ENVIO",
  "PROVEDOR_LISTA", "PROVEDOR_TEXTO", "PROVEDOR_BOTOES", "CRM_AVALIACAO_NOTA",
] as const;
type Etapa = typeof etapas[number];
const codigosLocais = new Set(["CIRCUITO_ABERTO", "CONEXAO_OU_RESPOSTA_INVALIDA", "RESPOSTA_VAZIA", "RESPOSTA_EXCEDE_LIMITE",
  "LISTA_INVALIDA", "CANAL_LISTA_INDISPONIVEL", "NUMERO_NAO_PERMITIDO", "EVOLUTION_SEM_COMPROVANTE",
  "CONTRATO_INVALIDO", "CONTRATO_TEXTO_INVALIDO", "ENVIO_SEM_COMPROVANTE"]);
const causasOpenAI: Readonly<Record<string,string>> = {
  model_not_found:"MODELO_INDISPONIVEL", unsupported_parameter:"PARAMETRO_NAO_SUPORTADO",
  unsupported_value:"VALOR_NAO_SUPORTADO", context_length_exceeded:"CONTEXTO_EXCEDIDO",
  invalid_api_key:"CHAVE_INVALIDA", insufficient_quota:"COTA_INSUFICIENTE",
};

export function causaOpenAI(dado: unknown): string | undefined {
  if (!dado || typeof dado !== "object" || !("error" in dado)) return;
  const erro = dado.error;
  if (!erro || typeof erro !== "object" || !("code" in erro) || typeof erro.code !== "string") return;
  return Object.hasOwn(causasOpenAI,erro.code) ? causasOpenAI[erro.code] : undefined;
}

function codigoSeguro(codigo: string) {
  return codigoHttpSeguro(codigo) || codigosLocais.has(codigo) || Object.values(causasOpenAI)
    .some(causa => codigo.endsWith("_"+causa) && codigoHttpSeguro(codigo.slice(0,-causa.length-1)));
}

export function diagnosticoHttpConversa(codigo: string): boolean {
  return etapas.some(etapa=>codigo.startsWith(etapa+"_") && codigoSeguro(codigo.slice(etapa.length+1)));
}

export function diagnosticoEnvioConversa(tipo: "LISTA" | "TEXTO" | "BOTOES", erro: unknown): Error {
  const codigo = erro instanceof Error && codigoSeguro(erro.message) ? erro.message : "ENVIO_SEM_COMPROVANTE";
  return new Error("PROVEDOR_" + tipo + "_" + codigo);
}

export async function diagnosticarHttp<T>(etapa: Etapa, chamada: () => Promise<T>): Promise<T> {
  try { return await chamada(); }
  catch (erro) {
    if (!(erro instanceof FalhaIntegracao)) throw erro;
    const codigo = codigoSeguro(erro.codigo) ? erro.codigo : "HTTP_"+(erro.status ?? 0);
    throw new FalhaIntegracao(etapa+"_"+(codigoSeguro(codigo) ? codigo : "CONEXAO_OU_RESPOSTA_INVALIDA"),erro.status);
  }
}
