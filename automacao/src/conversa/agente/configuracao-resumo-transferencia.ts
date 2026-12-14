import type { Parametro } from "./prompts.js";

export const chaveResumoTransferencia = "conversa.transferencia.resumo.habilitado";

export function resumoTransferenciaHabilitado(parametros: readonly Parametro[]) {
  return parametros.some(({chave,valor}) => chave === chaveResumoTransferencia && valor === "true");
}
