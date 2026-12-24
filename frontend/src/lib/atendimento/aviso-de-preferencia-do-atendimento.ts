/** E244: outra aba ou aparelho do mesmo usuário mudou uma marca pessoal de card. Só invalida; não traz o card. */
export interface AvisoDePreferenciaDoAtendimento {
  tipo: "PREFERENCIA_ATENDIMENTO_ALTERADA";
  eventoId: string;
  dados: Record<string, never>;
}

export function ehAvisoDePreferenciaDoAtendimento(valor: unknown): valor is AvisoDePreferenciaDoAtendimento {
  if (!valor || typeof valor !== "object") return false;
  const candidato = valor as Partial<AvisoDePreferenciaDoAtendimento>;
  return candidato.tipo === "PREFERENCIA_ATENDIMENTO_ALTERADA" && typeof candidato.eventoId === "string";
}
