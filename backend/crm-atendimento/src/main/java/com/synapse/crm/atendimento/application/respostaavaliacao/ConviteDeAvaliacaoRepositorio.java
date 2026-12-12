package com.synapse.crm.atendimento.application.respostaavaliacao;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** O que a E245 precisa ler para reconhecer a resposta a um convite de avaliacao. */
public interface ConviteDeAvaliacaoRepositorio {

    /** Chave {@code atendimento.resposta_avaliacao_no_finalizado}, guardada em memoria por poucos segundos. */
    boolean habilitada();

    /**
     * Chave {@code atendimento.resposta_avaliacao_janela_minutos}: por quanto tempo depois do envio o
     * convite ainda aceita resposta. Tem de acompanhar o prazo da automacao. Vazio quando o valor nao e
     * um numero positivo de minutos.
     */
    Optional<Duration> janela();

    /**
     * Os rotulos oferecidos pelo convite. Vazio quando a mensagem nao tem origem {@code AVALIACAO} ou
     * foi registrada sem opcoes.
     *
     * @param enviadoEm chave de particao da mensagem
     */
    List<String> opcoesDoConvite(UUID mensagemId, Instant enviadoEm);
}
