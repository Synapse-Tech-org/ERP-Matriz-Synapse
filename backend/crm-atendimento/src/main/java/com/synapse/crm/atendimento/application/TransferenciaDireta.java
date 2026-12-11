package com.synapse.crm.atendimento.application;

import java.util.UUID;

import com.synapse.crm.atendimento.domain.atendimento.Atendimento;

/**
 * Resultado de uma transferência para um destino pedido pela Automação. {@code destinoOriginalId} só existe quando as
 * férias dele mudaram o destino; {@code destinoEmFerias} quando se entregou a alguém de férias por falta de
 * substituto.
 */
public record TransferenciaDireta(Atendimento atendimento, UUID destinoOriginalId, boolean destinoEmFerias) {

    static TransferenciaDireta aoPedido(Atendimento atendimento, boolean destinoEmFerias) {
        return new TransferenciaDireta(atendimento, null, destinoEmFerias);
    }

    static TransferenciaDireta redirecionada(Atendimento atendimento, UUID destinoOriginalId) {
        return new TransferenciaDireta(atendimento, destinoOriginalId, false);
    }
}
