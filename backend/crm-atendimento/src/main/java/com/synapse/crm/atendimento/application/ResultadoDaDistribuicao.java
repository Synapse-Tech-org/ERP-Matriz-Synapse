package com.synapse.crm.atendimento.application;

import java.time.Instant;
import java.util.UUID;

import com.synapse.crm.atendimento.domain.atendimento.Atendimento;

/** O que aconteceu com um pedido de "proximo humano" que nao foi recusado. */
public sealed interface ResultadoDaDistribuicao {

    record Transferido(Atendimento atendimento) implements ResultadoDaDistribuicao {}

    /** @param primeiraVez {@code false} quando o atendimento ja estava na fila e so teve a posicao confirmada */
    record AguardandoHumano(UUID atendimentoId, Instant aguardandoDesde, boolean primeiraVez)
            implements ResultadoDaDistribuicao {}
}
