const fluxos = {
  "conversa-agente": "ia_",
  "followup-typescript": "fu_",
  "mensagens-sistematicas": "ms_",
  "classificacao-funil": "fn_",
  "resumo-manual": "ev_",
} as const;
export const fluxosMonitorados = Object.keys(fluxos);

export function idExecucaoOrigem(fluxo: string, id: string) {
  return Object.hasOwn(fluxos, fluxo) ? fluxos[fluxo as keyof typeof fluxos] + id : id;
}

export function recuperacaoIncidente(codigo: string) {
  if (/REGISTRO.*PENDENTE/.test(codigo)) return "RECONCILIAR_SOMENTE_REGISTRO_CRM";
  if (/INCERTO|SEM_COMPROVANTE|INTERROMPID/.test(codigo)) return "CONFERIR_COMPROVANTE_SEM_REENVIAR";
  return "INVESTIGAR_CAUSA_ANTES_DE_REPETIR";
}
