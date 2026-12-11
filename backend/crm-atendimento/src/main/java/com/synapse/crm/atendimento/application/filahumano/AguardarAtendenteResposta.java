package com.synapse.crm.atendimento.application.filahumano;

import java.time.Instant;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;

import com.synapse.crm.atendimento.domain.atendimento.Atendimento;

/**
 * Resposta do {@code aguardar-atendente}. Dois formatos, por {@code resultado}: {@code TRANSFERIDO} (alguem ficou
 * online antes de enfileirar; mesmos campos de uma transferencia) e {@code AGUARDANDO} (entrou na fila, ou ja estava).
 * Campo que nao se aplica nao aparece no JSON.
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record AguardarAtendenteResposta(
        String resultado,
        UUID atendimentoId,
        UUID atendenteId,
        String status,
        Instant aguardandoDesde,
        Boolean primeiraVez,
        Boolean dentroDoExpediente,
        Boolean redirecionadoPorFerias,
        Boolean destinoEmFerias) {

    public static final String TRANSFERIDO = "TRANSFERIDO";
    public static final String AGUARDANDO = "AGUARDANDO";

    /** A fila escolhe pelo rodízio, que já deixa de fora quem está de férias: os dois avisos são sempre falsos. */
    static AguardarAtendenteResposta transferido(Atendimento atendimento, boolean dentroDoExpediente) {
        return new AguardarAtendenteResposta(
                TRANSFERIDO, atendimento.id(), atendimento.atendenteId(), atendimento.status().name(), null, null,
                dentroDoExpediente, false, false);
    }

    static AguardarAtendenteResposta aguardando(
            UUID atendimentoId, FilaAguardandoHumanoRepositorio.Entrada entrada, boolean dentroDoExpediente) {
        return new AguardarAtendenteResposta(
                AGUARDANDO, atendimentoId, null, null, entrada.aguardandoDesde(), entrada.primeiraVez(),
                dentroDoExpediente, false, false);
    }

    /** O status HTTP segue o resultado: 202 para quem ficou na fila, 200 para quem foi transferido. */
    public boolean ficouNaFila() {
        return AGUARDANDO.equals(resultado);
    }
}
