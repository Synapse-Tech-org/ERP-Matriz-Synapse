/**
 * Os dois JSONs de horário que a automação lê: `sistematicas.expediente` (janelas semanais próprias das
 * mensagens sistemáticas) e `ia.distribuicao.fora_expediente`. Validação igual à da automação
 * (`sistematicas/regras.ts` e `agente/distribuicao-fora-expediente.ts`).
 */
import { ehObjeto, lerArrayJson } from "./conteudo-faq";

export type Periodo = Record<string, unknown> & { dia: number; inicio: string; fim: string };

const HORARIO = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function periodoValido({ dia, inicio, fim }: { dia: unknown; inicio: unknown; fim: unknown }): boolean {
  return typeof dia === "number" && Number.isInteger(dia) && dia >= 0 && dia <= 6
    && typeof inicio === "string" && typeof fim === "string"
    && HORARIO.test(inicio) && HORARIO.test(fim) && inicio < fim;
}

/** `null`: o valor gravado não é um expediente que a automação aceite. */
export function lerPeriodos(valor: string): Periodo[] | null {
  const lista = lerArrayJson(valor);
  if (!lista.valido) return null;
  const todosValidos = lista.itens.every((item) => ehObjeto(item)
    && periodoValido({ dia: item.dia, inicio: item.inicio, fim: item.fim }));
  return todosValidos ? (lista.itens as Periodo[]) : null;
}

export function escreverPeriodos(periodos: readonly Periodo[]): string {
  return JSON.stringify(periodos);
}

export const LIMITE_AVISO_FORA_DO_EXPEDIENTE = 300;

export type ForaDoExpediente = Record<string, unknown> & { ativa: boolean; avisoFallback?: string };

/** `null`: a automação trataria o valor como inválido. Vazio é o mesmo que desligado. */
export function lerForaDoExpediente(valor: string): ForaDoExpediente | null {
  if (valor === "") return { ativa: false };
  let config: unknown;
  try {
    config = JSON.parse(valor);
  } catch {
    return null;
  }
  if (!ehObjeto(config)) return null;
  if (config.ativa === false) return config as ForaDoExpediente;
  if (config.ativa !== true) return null;
  const aviso = config.avisoFallback;
  if (aviso !== undefined && (typeof aviso !== "string" || !aviso.trim() || aviso.length > LIMITE_AVISO_FORA_DO_EXPEDIENTE)) {
    return null;
  }
  return config as ForaDoExpediente;
}

/** Aviso em branco sai do JSON: a automação recusa texto vazio e usa o dela quando o campo não vem. */
export function escreverForaDoExpediente(atual: ForaDoExpediente, ativa: boolean, aviso: string): string {
  const demais: Record<string, unknown> = { ...atual };
  delete demais.avisoFallback;
  return JSON.stringify({ ...demais, ativa, ...(aviso.trim() ? { avisoFallback: aviso } : {}) });
}
