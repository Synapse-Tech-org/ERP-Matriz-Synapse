import type { Atendente } from "./opcoes-transferencia.js";
import type { AtendenteListavel } from "./atendente-indisponivel.js";

export interface TransferirAtendimento {
  (atendenteId: string | null, equipe?: ReadonlyArray<Atendente>, porLista?:boolean, escolhido?:Atendente,
    informacoes?:string, listaCompleta?:ReadonlyArray<AtendenteListavel>): Promise<void>;
}

export type SolicitarTransferencia = (atendenteId: string | null, informacoes?: string) => Promise<void>;

export const ferramentaTransferencia = {
  type: "function",
  function: {
    name: "transferir_atendimento",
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
    strict: true,
    parameters: {
      type: "object",
      properties: { setorId: { type: "string" } },
      required: ["setorId"],
      additionalProperties: false,
    },
  },
} as const;

export const ferramentaPedirEscolhaSetor = {
  type: "function",
  function: {
    name: "pedir_escolha_de_setor",
    strict: true,
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
} as const;

export function validarEscolhaSetor(argumentos: unknown): void {
  let dados: unknown;
  if (typeof argumentos === "string") {
    try { dados = JSON.parse(argumentos); }
    catch { throw new Error("TRANSFERENCIA_ARGUMENTOS_INVALIDOS"); }
  }
  if (!dados || typeof dados !== "object" || Array.isArray(dados) || Object.keys(dados).length)
    throw new Error("TRANSFERENCIA_ARGUMENTOS_INVALIDOS");
}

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
