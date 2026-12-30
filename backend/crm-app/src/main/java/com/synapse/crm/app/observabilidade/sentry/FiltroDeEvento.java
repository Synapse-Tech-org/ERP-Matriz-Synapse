package com.synapse.crm.app.observabilidade.sentry;

import java.util.OptionalInt;
import java.util.function.BooleanSupplier;

import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.classic.spi.ThrowableProxy;
import io.sentry.Hint;
import io.sentry.SentryEvent;
import io.sentry.SentryOptions;
import io.sentry.TypeCheckHint;

/**
 * Ultima etapa antes do envio. Descarta o evento que o SDK montou (mensagem formatada, parametros, MDC, thread) e
 * devolve um novo, so com o permitido. Se algo aqui lancar, o SDK descarta o evento: nada sai sem passar pelo filtro.
 */
class FiltroDeEvento implements SentryOptions.BeforeSendCallback {

    private final ControleDeCota cota;
    private final MontadorDeEvento montador;
    private final BooleanSupplier desligando;

    FiltroDeEvento(ControleDeCota cota, MontadorDeEvento montador, BooleanSupplier desligando) {
        this.cota = cota;
        this.montador = montador;
        this.desligando = desligando;
    }

    @Override
    public SentryEvent execute(SentryEvent original, Hint origem) {
        if (!(origem.get(TypeCheckHint.SENTRY_SYNTHETIC_EXCEPTION) instanceof ILoggingEvent registro)) {
            return null;
        }
        CadeiaDeCausas causas = CadeiaDeCausas.de(excecaoDo(registro));
        if (ErrosIgnorados.ignorar(registro.getLoggerName(), causas, desligando.getAsBoolean())) {
            return null;
        }
        OptionalInt suprimidos = cota.autorizar(assinatura(registro, causas));
        return suprimidos.isPresent() ? montador.montar(registro, causas, suprimidos.getAsInt()) : null;
    }

    private static Throwable excecaoDo(ILoggingEvent registro) {
        return registro.getThrowableProxy() instanceof ThrowableProxy proxy ? proxy.getThrowable() : null;
    }

    /** O que faz dois erros serem o mesmo: tipo + primeira linha nossa; sem ela, logger + modelo (e o tipo, se houver). */
    private static String assinatura(ILoggingEvent registro, CadeiaDeCausas causas) {
        String tipo = causas.vazia() ? "" : causas.elos().getFirst().getClass().getName();
        return causas.primeiraLinhaNossa()
                .map(linha -> tipo + "|" + linha)
                .orElseGet(() -> tipo + "|" + registro.getLoggerName() + "|" + MontadorDeEvento.textoModelo(registro));
    }
}
