package com.synapse.crm.atendimento.application.filahumano;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * O que a fila de nova tentativa escreve no log, sempre com o mesmo marcador e so com ids e tempo de espera: nada do
 * paciente nem da conversa.
 */
public final class LogDaFila {

    /** Marcador de busca para entrar, distribuir, sair e rodada sem destino. */
    public static final String MARCADOR = "[FILA_AGUARDANDO_ATENDENTE]";

    private static final Logger log = LoggerFactory.getLogger(LogDaFila.class);

    private LogDaFila() {}

    public static void entrou(UUID atendimentoId, UUID setorId) {
        log.info("{} entrou atendimentoId={} setorId={}", MARCADOR, atendimentoId, setorId);
    }

    /** Saiu sem passar pela rodada: finalizado, assumido, transferido ou devolvido para a IA. */
    public static void saiuPorMudanca(UUID atendimentoId, Instant entrouEm, Instant agora) {
        log.info("{} saiu motivo=ATENDIMENTO_MUDOU atendimentoId={} esperaSegundos={}",
                MARCADOR, atendimentoId, Duration.between(entrouEm, agora).toSeconds());
    }
}
