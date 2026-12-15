package com.synapse.crm.atendimento.application.reenvio;

/** Resultado da avaliacao do reenvio automatico; o nome vai para o log de diagnostico, sem dado do cliente. */
public enum DecisaoDeReenvio {
    AGENDAR,
    /** Nao veio de atendente do CRM: automacao, campanha, sistema ou envio feito fora do CRM. */
    NAO_E_DO_CRM,
    /** A mensagem nao esta mais em falha (outra execucao ja agiu, ou o provedor confirmou depois). */
    NAO_ESTA_EM_FALHA,
    JA_REENVIADA_AUTOMATICAMENTE,
    JA_REENVIADA_MANUALMENTE,
    ATENDIMENTO_FINALIZADO,
    /** A falha chegou tarde: reenviar poria uma mensagem fora de contexto na conversa. */
    FORA_DA_JANELA
}
