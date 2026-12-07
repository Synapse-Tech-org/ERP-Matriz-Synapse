package com.synapse.crm.atendimento.domain.filahumano;

/** Por que um item deixou a fila "aguardando humano"; espelha o CHECK da V137. */
public enum MotivoSaidaDaFila {
    /** A rodada entregou o atendimento a um atendente. */
    DISTRIBUIDO,
    /** O atendimento saiu da IA por outro caminho: finalizado, assumido ou transferido. */
    ATENDIMENTO_MUDOU,
    /** Retirada por operacao manual; nenhum fluxo da aplicacao grava este valor hoje. */
    CANCELADO
}
