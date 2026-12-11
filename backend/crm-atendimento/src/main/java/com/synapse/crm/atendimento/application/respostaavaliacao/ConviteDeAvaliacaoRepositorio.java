package com.synapse.crm.atendimento.application.respostaavaliacao;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** O que a E245 precisa ler para reconhecer a resposta a um convite de avaliacao. */
public interface ConviteDeAvaliacaoRepositorio {

    /** Chave {@code atendimento.resposta_avaliacao_no_finalizado}, guardada em memoria por poucos segundos. */
    boolean habilitada();

    /**
     * Os rotulos oferecidos pelo convite. Vazio quando a mensagem nao tem origem {@code AVALIACAO} ou
     * foi registrada sem opcoes.
     *
     * @param enviadoEm chave de particao da mensagem
     */
    List<String> opcoesDoConvite(UUID mensagemId, Instant enviadoEm);
}
