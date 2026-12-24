import { ErroDeApi } from "@/lib/api/errors";

import type { ErroDeCampo, Produto } from "./types";

/** Problem Details do catálogo: `codigo = "CATALOGO_<MOTIVO>"` (§1, §3.6). */
export function codigoDoCatalogo(erro: unknown): string | null {
  const codigo = erro instanceof ErroDeApi ? erro.problema?.codigo : undefined;
  return codigo?.startsWith("CATALOGO_") ? codigo.slice("CATALOGO_".length) : null;
}

function extra(erro: unknown): Record<string, unknown> {
  return erro instanceof ErroDeApi && erro.problema ? (erro.problema as Record<string, unknown>) : {};
}

/** 409 `CONFLITO_DE_VERSAO` traz o produto como está agora no servidor. */
export function produtoAtualDoConflito(erro: unknown): Produto | null {
  if (!(erro instanceof ErroDeApi) || erro.status !== 409) return null;
  const atual = extra(erro).atual;
  return typeof atual === "object" && atual !== null && "id" in atual ? (atual as Produto) : null;
}

/** 422 `VALORES_INVALIDOS` aponta a célula e o motivo de cada recusa. */
export function errosDeCampo(erro: unknown): ErroDeCampo[] {
  const erros = extra(erro).erros;
  return Array.isArray(erros)
    ? erros.filter((item): item is ErroDeCampo => typeof item?.campo === "string" && typeof item?.motivo === "string")
    : [];
}

/** Texto em português que o backend manda em `detail` (sem dado sensível, §3.6), ou o texto genérico. */
export function mensagemDoProblema(erro: unknown, padrao: string): string {
  return erro instanceof ErroDeApi && erro.problema?.detail ? erro.problema.detail : padrao;
}
