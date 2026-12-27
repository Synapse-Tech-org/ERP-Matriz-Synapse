export const chaveMenuSetores = "conversa.transferencia.perguntar_setor";

export interface ConfigMenu {
  modo: "automatico" | "interativo" | "numerado";
  abertura: string;
  invalida: string;
}

export function lerMenu(valor = "false"): ConfigMenu | undefined {
  if (valor === "true" || valor === "false")
    return {modo:valor === "true" ? "interativo" : "automatico", abertura:"", invalida:""};
  try {
    const {modo, abertura, invalida} = JSON.parse(valor);
    if (!["automatico","interativo","numerado"].includes(modo) ||
        typeof abertura !== "string" || typeof invalida !== "string" ||
        abertura.length > 1000 || invalida.length > 1000 ||
        (modo === "numerado" && (!abertura.trim() || !invalida.trim()))) return;
    return {modo, abertura, invalida};
  } catch { return; }
}
