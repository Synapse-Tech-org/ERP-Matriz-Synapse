const motivos = ["TIPO_IGNORADO", "FORA_DO_PUBLICO", "DUPLICADO"] as const;
export type MotivoDescarte = typeof motivos[number];
export type Descartes = Partial<Record<MotivoDescarte, number>>;

export function lerDescartes(valor: unknown) {
  if (!valor || typeof valor !== "object") return [];
  const registro = valor as Record<string, unknown>;
  return motivos.flatMap(motivo => {
    const quantidade = registro[motivo];
    return typeof quantidade === "number" && Number.isSafeInteger(quantidade) && quantidade > 0
      ? [{ motivo, quantidade }]
      : [];
  });
}
