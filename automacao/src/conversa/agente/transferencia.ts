import type { Atendente } from "./opcoes-transferencia.js";

export interface TransferirAtendimento {
  (atendenteId: string | null, equipe?: ReadonlyArray<Atendente>, porLista?:boolean): Promise<void>;
}

export const ferramentaTransferencia = {
  type: "function",
  function: {
    name: "transferir_atendimento",
    description: "Atende um pedido de atendimento humano. Use o ID disponivel escolhido pelo cliente ou null. Sem escolha, a aplicacao decide se mostra a lista ou usa o rodizio.",
    strict: true,
    parameters: {
      type: "object",
      properties: { atendenteId: { type: ["string", "null"] } },
      required: ["atendenteId"],
      additionalProperties: false,
    },
  },
} as const;

export function nomePedidoPeloCliente(texto:string) {
  const nome = texto.trim().match(/^(?:(?:eu )?(?:quero|gostaria de|preciso) )?(?:falar|conversar) com (?:(?:o|a) )?(?:atendente )?([\p{L}][\p{L}\p{M}' -]{1,79})[.!?]?$/iu)?.[1]?.trim();
  if (!nome || /^(?:um|uma|algu[e\u00e9]m|qualquer|atendente|humano|equipe|suporte)\b/iu.test(nome)) return null;
  return nome;
}

export function destinoDaFerramenta(argumentos: unknown): string | null {
  if (typeof argumentos !== "string") throw new Error("TRANSFERENCIA_ARGUMENTOS_INVALIDOS");
  let dados: unknown;
  try { dados = JSON.parse(argumentos); }
  catch { throw new Error("TRANSFERENCIA_ARGUMENTOS_INVALIDOS"); }
  if (dados && typeof dados === "object" && Object.keys(dados).length === 1 && "atendenteId" in dados) {
    if (dados.atendenteId === null) return null;
    if (typeof dados.atendenteId === "string" && /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(dados.atendenteId))
      return dados.atendenteId;
  }
  throw new Error("TRANSFERENCIA_ARGUMENTOS_INVALIDOS");
}
