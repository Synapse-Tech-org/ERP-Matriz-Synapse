export const chaveEscopoMemoria = "conversa.memoria.escopo";
export const escoposMemoria = ["LEAD","ATENDIMENTO"] as const;
export type EscopoMemoria = typeof escoposMemoria[number];

export function escopoMemoriaValido(valor: unknown): valor is EscopoMemoria {
  return valor === "LEAD" || valor === "ATENDIMENTO";
}

export function lerEscopoMemoria(parametros: readonly {chave:string;valor:string}[]): EscopoMemoria {
  const valor = parametros.find(p=>p.chave===chaveEscopoMemoria)?.valor;
  if (valor === undefined) return "LEAD";
  if (!escopoMemoriaValido(valor)) throw new Error("MEMORIA_ESCOPO_INVALIDO");
  return valor;
}
