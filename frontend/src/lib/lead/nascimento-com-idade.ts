import type { TextosEditoresDaFicha } from "@/lib/config/schema-ficha";

import { formatarDataCivil, idadeEmAnos } from "./dados-pessoais";

/** "21/05/1990 · 36 anos"; `null` quando não há data válida. */
export function nascimentoComIdade(valor: unknown, textos: TextosEditoresDaFicha): string | null {
  const data = formatarDataCivil(valor);
  if (!data) return null;
  const idade = idadeEmAnos(valor);
  if (idade === null) return data;
  return `${data} · ${(idade === 1 ? textos.idadeUm : textos.idadeVarios).replace("{n}", String(idade))}`;
}
