package com.synapse.crm.atendimento.application;

import java.util.UUID;

import com.synapse.crm.atendimento.domain.atendimento.Atendimento;

/**
 * Resultado de uma transferência para um destino pedido pela Automação. {@code destinoOriginalId} só existe quando as
 * férias dele mudaram o destino; {@code destinoEmFerias} fica por
 * compatibilidade do contrato e é sempre falso: sem substituto o destino de férias vai para o rodízio.
 */
public record TransferenciaDireta(Atendimento atendimento, UUID destinoOriginalId, boolean destinoEmFerias) {

    static TransferenciaDireta aoPedido(Atendimento atendimento) {
        return new TransferenciaDireta(atendimento, null, false);
    }

    static TransferenciaDireta redirecionada(Atendimento atendimento, UUID destinoOriginalId) {
        return new TransferenciaDireta(atendimento, destinoOriginalId, false);
    }
}
