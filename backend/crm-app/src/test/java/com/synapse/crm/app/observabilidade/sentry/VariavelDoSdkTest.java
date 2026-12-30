package com.synapse.crm.app.observabilidade.sentry;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.file.Path;
import java.time.Clock;
import java.util.List;
import java.util.concurrent.TimeUnit;

import ch.qos.logback.classic.LoggerContext;
import io.sentry.Sentry;
import io.sentry.logback.SentryAppender;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.slf4j.LoggerFactory;

/**
 * O SDK le SENTRY_DSN sozinho e se inicializa sem o nosso filtro. Variavel de ambiente so existe de verdade em outro
 * processo, entao cada caso roda numa JVM propria.
 */
class VariavelDoSdkTest {

    @TempDir
    private Path pasta;

    @Test
    void controleOAppenderPuroLigariaPelaVariavelDoSdk() throws Exception {
        try (ServidorSentryFalso doSdk = ServidorSentryFalso.queResponde()) {
            executar(AppenderPuro.class, "", doSdk.dsn());

            assertThat(doSdk.eventos()).as("se isto falhar, os outros testes nao provam nada").isNotEmpty();
        }
    }

    @Test
    void comANossaVaziaAVariavelDoSdkNaoLigaNada() throws Exception {
        try (ServidorSentryFalso doSdk = ServidorSentryFalso.queResponde()) {
            executar(NossaCaptura.class, "", doSdk.dsn());

            assertThat(doSdk.conexoes()).isZero();
        }
    }

    @Test
    void comANossaPreenchidaAVariavelDoSdkContinuaIgnorada() throws Exception {
        try (ServidorSentryFalso doSdk = ServidorSentryFalso.queResponde();
                ServidorSentryFalso nosso = ServidorSentryFalso.queResponde()) {
            executar(NossaCaptura.class, nosso.dsn(), doSdk.dsn());

            assertThat(nosso.eventos()).hasSize(1);
            assertThat(doSdk.conexoes()).isZero();
        }
    }

    @Test
    void comANossaInvalidaAVariavelDoSdkContinuaIgnorada() throws Exception {
        try (ServidorSentryFalso doSdk = ServidorSentryFalso.queResponde()) {
            executar(NossaCaptura.class, "invalido", doSdk.dsn());

            assertThat(doSdk.conexoes()).isZero();
        }
    }

    private void executar(Class<?> programa, String nossoDsn, String dsnDoSdk) throws Exception {
        String java = Path.of(System.getProperty("java.home"), "bin", "java").toString();
        ProcessBuilder processo = new ProcessBuilder(List.of(java, "-Xmx128m", programa.getName(), nossoDsn))
                .redirectErrorStream(true)
                .redirectOutput(pasta.resolve("saida.log").toFile());
        // Pelo ambiente: o classpath do modulo passa do limite de linha de comando do Windows.
        processo.environment().put("CLASSPATH", classpath());
        processo.environment().put("SENTRY_DSN", dsnDoSdk);
        Process emExecucao = processo.start();
        assertThat(emExecucao.waitFor(60, TimeUnit.SECONDS)).isTrue();
        assertThat(emExecucao.exitValue()).isZero();
    }

    private static String classpath() {
        return System.getProperty("surefire.test.class.path", System.getProperty("java.class.path"));
    }

    static final class NossaCaptura {
        public static void main(String[] argumentos) {
            CapturaDeErros captura = new CapturaDeErros(
                    new SentryProperties(argumentos.length == 0 ? "" : argumentos[0], "hml", "abc1234", "", null, 10, 30),
                    Clock.systemUTC());
            captura.start();
            LoggerFactory.getLogger(NossaCaptura.class).error("falhou", new IllegalStateException());
            Sentry.flush(5_000);
        }
    }

    static final class AppenderPuro {
        public static void main(String[] argumentos) {
            LoggerContext contexto = (LoggerContext) LoggerFactory.getILoggerFactory();
            SentryAppender appender = new SentryAppender();
            appender.setContext(contexto);
            appender.start();
            contexto.getLogger("ROOT").addAppender(appender);
            LoggerFactory.getLogger(AppenderPuro.class).error("falhou", new IllegalStateException());
            Sentry.flush(5_000);
        }
    }
}
