import type { Atendente } from "./opcoes-transferencia.js";

export interface TransferirAtendimento {
  (atendenteId: string | null, equipe?: ReadonlyArray<Atendente>, porLista?:boolean, escolhido?:Atendente): Promise<void>;
}

export const ferramentaTransferencia = {
  type: "function",
  function: {
    name: "transferir_atendimento",
    description: "Interprete a conversa livremente. Se o cliente pedir um atendente pelo nome, copie somente o ID da correspondencia unica em LISTA_DE_ATENDENTES. Se o nome nao existir ou for ambiguo, nao chame a ferramenta; peca esclarecimento. Use null somente para um pedido humano sem nome especifico.",
    strict: true,
    parameters: {
      type: "object",
      properties: { atendenteId: { type: ["string", "null"] } },
      required: ["atendenteId"],
      additionalProperties: false,
    },
  },
} as const;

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
