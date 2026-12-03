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
] as const;

export type DecisaoConversa = typeof decisoes[number];
export type RegistrarDecisaoConversa = (decisao: DecisaoConversa) => void;

export function lerDecisoesConversa(valor: unknown): DecisaoConversa[] {
  return Array.isArray(valor) ? valor.filter((d): d is DecisaoConversa => decisoes.some(c => c === d)) : [];
}
