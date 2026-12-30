package com.synapse.crm.app.observabilidade.sentry;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicReference;

import io.sentry.ILogger;
import io.sentry.SentryLevel;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Traduz as falhas internas do SDK num unico aviso nosso. O texto do SDK e descartado porque pode trazer o DSN, e o
 * nivel e WARN para a falha nunca virar outro evento.
 */
class AvisoDeFalhaDoSdk implements ILogger {

    private static final Logger log = LoggerFactory.getLogger(AvisoDeFalhaDoSdk.class);
    private static final Duration INTERVALO = Duration.ofMinutes(30);

    private final Clock relogio;
    private final AtomicReference<Instant> ultimoAviso = new AtomicReference<>(Instant.EPOCH);

    AvisoDeFalhaDoSdk(Clock relogio) {
        this.relogio = relogio;
    }

    @Override
    public void log(SentryLevel nivel, String mensagem, Object... argumentos) {
        avisar(nivel);
    }

    @Override
    public void log(SentryLevel nivel, String mensagem, Throwable erro) {
        avisar(nivel);
    }

    @Override
    public void log(SentryLevel nivel, Throwable erro, String mensagem, Object... argumentos) {
        avisar(nivel);
    }

    @Override
    public boolean isEnabled(SentryLevel nivel) {
        return nivel != null && nivel.ordinal() >= SentryLevel.ERROR.ordinal();
    }

    private void avisar(SentryLevel nivel) {
        Instant agora = relogio.instant();
        Instant anterior = ultimoAviso.get();
        boolean podeAvisar = isEnabled(nivel) && !agora.isBefore(anterior.plus(INTERVALO));
        if (podeAvisar && ultimoAviso.compareAndSet(anterior, agora)) {
            log.warn("[SENTRY_INDISPONIVEL] o envio de erros ao Sentry falhou; o CRM segue normal.");
        }
    }
}
