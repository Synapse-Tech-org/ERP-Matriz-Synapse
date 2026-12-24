import { z } from "zod";

import { TEXTOS_AUTOMACAO_V2_PADRAO, type TextosAutomacaoV2 } from "./textos-automacao-v2.padrao";

/**
 * Catálogo da instância por cima do padrão: frontend e backend sobem em imagens separadas, e um
 * `textos.json` anterior a esta tela não pode derrubar o app inteiro na validação.
 */
function mesclar<T>(padrao: T, valor: unknown): T {
  if (typeof padrao === "string") return (typeof valor === "string" ? valor : padrao) as T;
  const origem = typeof valor === "object" && valor !== null ? (valor as Record<string, unknown>) : {};
  return Object.fromEntries(
    Object.entries(padrao as Record<string, unknown>).map(([chave, item]) => [chave, mesclar(item, origem[chave])]),
  ) as T;
}

export const TextosAutomacaoV2Schema = z
  .record(z.string(), z.unknown())
  .prefault({})
  .transform((valor): TextosAutomacaoV2 => mesclar(TEXTOS_AUTOMACAO_V2_PADRAO, valor));
