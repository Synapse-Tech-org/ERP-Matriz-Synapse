import type { Atendente } from "./opcoes-transferencia.js";

export interface TransferirAtendimento {
  (atendenteId: string | null, equipe?: ReadonlyArray<Atendente>, porLista?:boolean, escolhido?:Atendente,
    informacoes?:string): Promise<void>;
}

export type SolicitarTransferencia = (atendenteId: string | null, informacoes?: string) => Promise<void>;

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

export const ferramentaTransferenciaSetor = {
  type: "function",
  function: {
    name: "transferir_para_setor",
    description: "Em pedido humano sem nome especifico, interprete o assunto da conversa e copie o ID do unico setor adequado em LISTA_DE_SETORES. Em caso de duvida, use transferir_atendimento com atendenteId null para oferecer alternativas.",
    strict: true,
    parameters: {
      type: "object",
      properties: { setorId: { type: "string" } },
      required: ["setorId"],
      additionalProperties: false,
    },
  },
} as const;

export function setorDaFerramenta(argumentos: unknown, setores: readonly { id: string }[]): string | undefined {
  if (typeof argumentos !== "string") return undefined;
  let dados: unknown;
  try { dados = JSON.parse(argumentos); }
  catch { return undefined; }
  if (!dados || typeof dados !== "object" || Object.keys(dados).length !== 1 || !("setorId" in dados)) return undefined;
  // O modelo sugere; somente o catalogo do CRM autoriza o destino.
  return setores.find(setor => setor.id === dados.setorId)?.id;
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
