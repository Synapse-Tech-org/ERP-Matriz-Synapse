import { chavesPrompt, type Parametro } from "./prompts.js";

export const chavesRegrasPrompt = {
  foraComEncaminhamento: "conversa.ia.regra.fora_com_encaminhamento",
  foraComHistorico: "conversa.ia.regra.fora_com_historico",
  semEquipe: "conversa.ia.regra.sem_equipe",
  escolhaSetor: "conversa.ia.regra.escolha_setor",
  transferenciaNominal: "conversa.ia.regra.transferencia_nominal",
  transferenciaSetor: "conversa.ia.regra.transferencia_setor",
  setorAutomatico: "conversa.ia.regra.setor_automatico",
  confirmarTransferencia: "conversa.ia.regra.confirmar_transferencia",
  saudacao: "conversa.ia.regra.saudacao",
  apresentar: "conversa.ia.regra.apresentar",
  precos: "conversa.ia.regra.precos",
  resumo: "conversa.ia.regra.resumo",
  router: "conversa.ia.regra.router",
  imagem: chavesPrompt.imagem,
} as const;

export type RegraPrompt = keyof typeof chavesRegrasPrompt;
type RegrasPrompt = Partial<Record<RegraPrompt, string>>;
export const limiteRegraPrompt = 32_000;
export const variavelSaudacao = "{{saudacao_inicial}}";
export const conjuntoChavesRegraPrompt: ReadonlySet<string> = new Set(Object.values(chavesRegrasPrompt));

export function lerRegrasPrompt(parametros: readonly Parametro[]): RegrasPrompt {
  const valores = new Map(parametros.map(({chave,valor}) => [chave,valor]));
  return Object.fromEntries(Object.entries(chavesRegrasPrompt)
    .map(([regra,chave]) => [regra,valores.get(chave)?.trim()]));
}

export interface EstadoOperacionalPrompt {
  primeira_mensagem: boolean;
  apresentar_assistente_virtual: boolean;
  informar_precos_da_base: boolean;
  expediente_aberto?: boolean | null;
  encaminhamento_fora_expediente_ativo?: boolean;
  atendentes_disponiveis?: number;
  menu_setores_habilitado?: boolean;
  setor_automatico_habilitado?: boolean | undefined;
  tem_historico?: boolean;
}

function regraOperacional(estado: EstadoOperacionalPrompt): RegraPrompt | undefined {
  if (estado.menu_setores_habilitado && estado.expediente_aberto !== false) return "escolhaSetor";
  if (estado.expediente_aberto === false && estado.encaminhamento_fora_expediente_ativo) return "foraComEncaminhamento";
  if (estado.expediente_aberto === false && estado.tem_historico) return "foraComHistorico";
  if (estado.atendentes_disponiveis === 0) return "semEquipe";
}

export function instrucoesDaResposta(regras: RegrasPrompt, contexto: {
  estado?: EstadoOperacionalPrompt | undefined;
  saudacao?: string | undefined;
  institucional: boolean;
  transferencia: boolean;
  setor: boolean;
  resumo: boolean;
}): string[] {
  const {estado,saudacao} = contexto;
  const operacional = !contexto.institucional && estado ? regraOperacional(estado) : undefined;
  return [
    estado?.primeira_mensagem && estado.apresentar_assistente_virtual && regras.apresentar,
    estado?.informar_precos_da_base && regras.precos,
    regras.confirmarTransferencia,
    operacional && regras[operacional],
    contexto.transferencia && regras.transferenciaNominal,
    contexto.setor && (estado?.setor_automatico_habilitado ? regras.setorAutomatico : regras.transferenciaSetor),
    contexto.transferencia && contexto.resumo && regras.resumo,
    saudacao && regras.saudacao?.replaceAll(variavelSaudacao,saudacao),
  ].filter((valor): valor is string => typeof valor === "string" && Boolean(valor.trim()));
}
