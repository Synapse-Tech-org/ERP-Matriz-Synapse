import { ehCodigoMidia, type CodigoMidia } from "./agrupar-mensagens.js";

const decisoes = [
  "ROUTER_DUVIDA_INSTITUCIONAL", "ROUTER_TRIAGEM_OU_TRANSFERENCIA", "ROUTER_OUTRO",
  "CAMINHO_INSTITUCIONAL", "CAMINHO_TRIAGEM", "CAMINHO_TRIAGEM_SEM_FERRAMENTA",
  "CLIQUE_LISTA_ATENDENTES", "FERRAMENTA_TRANSFERENCIA_ACIONADA",
  "TRANSFERENCIA_POR_LISTA", "TRANSFERENCIA_POR_RODIZIO", "TRANSFERENCIA_POR_NOME",
  "LISTA_SEM_ATENDENTES_ELEGIVEIS", "CRM_RECUSOU_TRANSFERENCIA_SEM_ATENDENTE",
  "SAIR_PENDENCIA_ABERTA", "SAIR_ATENDIMENTO_FINALIZADO", "SAIR_PENDENCIA_CONCLUIDA",
  "ENVIO_ACEITO_PELO_PROVEDOR", "REGISTRO_CONCLUIDO_NO_CRM",
  "TRANSFERENCIA_CONFIRMADA_NO_CRM",
  "RESET_MEMORIA_LIMPA",
  "AVALIACAO_PENDENCIA_ABERTA", "AVALIACAO_PENDENCIA_ENCERRADA", "AVALIACAO_NOTA_REGISTRADA",
  "FOLLOWUP_CICLO_RETOMADO", "FOLLOWUP_OPT_OUT_PERSISTIDO",
  "BUFFER_LOTE_AGREGADO", "BUFFER_CONTEXTO_TRUNCADO",
] as const;

export type DecisaoConversa = typeof decisoes[number] | CodigoMidia;
export type RegistrarDecisaoConversa = (decisao: DecisaoConversa) => void;

export function lerDecisoesConversa(valor: unknown): DecisaoConversa[] {
  return Array.isArray(valor) ? valor.filter((d): d is DecisaoConversa =>
    typeof d === "string" && (decisoes.some(c => c === d) || ehCodigoMidia(d))) : [];
}
