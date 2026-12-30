package com.synapse.crm.app.observabilidade.sentry;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.io.IOException;
import java.net.ConnectException;
import java.sql.SQLException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.StreamSupport;

import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.fasterxml.jackson.databind.JsonNode;
import io.sentry.Sentry;
import org.apache.catalina.connector.ClientAbortException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.support.StaticApplicationContext;
import org.springframework.scheduling.config.ScheduledTaskRegistrar;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;

import com.synapse.crm.app.config.AgendamentoConfig;

/** O caminho inteiro, do {@code log.error} ao byte enviado, contra um servidor HTTP local no lugar do Sentry. */
class CapturaDeErrosTest {

    private static final Logger log = LoggerFactory.getLogger(CapturaDeErrosTest.class);
    private static final Logger DE_BIBLIOTECA = LoggerFactory.getLogger("org.biblioteca.Cliente");

    private static final String NOME = "Joaquina Teste";
    private static final String TELEFONE = "5561999998888";
    private static final String CPF = "123.456.789-09";
    private static final String CONVERSA = "minha pressao subiu de novo";
    private static final String TOKEN = "eyJhbGciOi.segredo.assinatura";

    private final RelogioDeTeste relogio = new RelogioDeTeste();
    private ServidorSentryFalso servidor = ServidorSentryFalso.queResponde();
    private CapturaDeErros captura;

    @AfterEach
    void desligar() {
        MDC.clear();
        if (captura != null && captura.isRunning()) {
            captura.stop();
        }
        servidor.close();
    }

    @Test
    void eventoTemSoOsCamposPermitidos() {
        ligar(servidor.dsn());
        MDC.put("lead", TELEFONE);
        SQLException banco = new SQLException("Key (telefone)=(" + TELEFONE + ") already exists.", "23505");
        IllegalStateException erro = new IllegalStateException("TELEFONE_INVALIDO", new RuntimeException(NOME, banco));

        log.error("{} falha ao salvar lead {} cpf {}: {}", "[ALERTA_EXEMPLO]", NOME, CPF, CONVERSA, erro);

        JsonNode evento = esperarEventos(1).getFirst();
        List<String> campos = new ArrayList<>();
        evento.fieldNames().forEachRemaining(campos::add);
        assertThat(campos).isSubsetOf("event_id", "timestamp", "platform", "level", "logger", "message", "exception",
                "tags", "environment", "release", "contexts");
        assertThat(evento.path("contexts")).isEmpty();
        assertThat(evento.path("message").toString())
                .isEqualTo("{\"formatted\":\"{} falha ao salvar lead {} cpf {}: {}\"}");
        assertThat(evento.path("environment").asText()).isEqualTo("hml");
        assertThat(evento.path("release").asText()).isEqualTo("abc1234");
        assertThat(evento.path("tags").path(MontadorDeEvento.TAG_MARCADOR).asText()).isEqualTo("[ALERTA_EXEMPLO]");
        assertThat(evento.path("tags").path(MontadorDeEvento.TAG_SQLSTATE).asText()).isEqualTo("23505");

        JsonNode excecoes = evento.path("exception").path("values");
        assertThat(excecoes.findValuesAsText("type"))
                .containsExactly("SQLException", "RuntimeException", "IllegalStateException");
        assertThat(excecoes.findValuesAsText("value")).containsExactly("", "", "TELEFONE_INVALIDO");
        JsonNode linhas = excecoes.get(2).path("stacktrace").path("frames");
        JsonNode ultima = linhas.get(linhas.size() - 1);
        assertThat(ultima.path("module").asText()).isEqualTo(getClass().getName());
        assertThat(ultima.path("function").asText()).isEqualTo("eventoTemSoOsCamposPermitidos");
        assertThat(ultima.path("lineno").asInt()).isPositive();
        assertThat(ultima.path("in_app").asBoolean()).isTrue();
        assertQueNadaVazou();
    }

    @Test
    void mensagemJaFormatadaPorBibliotecaNaoSai() {
        ligar(servidor.dsn());

        DE_BIBLIOTECA.error("Falha com " + NOME + " " + TELEFONE + " em /leads/42?token=" + TOKEN);

        JsonNode evento = esperarEventos(1).getFirst();
        assertThat(evento.path("message").path("formatted").asText()).isEqualTo(MontadorDeEvento.TEXTO_DE_BIBLIOTECA);
        assertThat(evento.path("logger").asText()).isEqualTo("org.biblioteca.Cliente");
        assertQueNadaVazou();
    }

    @Test
    void nomeProprioEmMaiusculasNaoPassaPorCodigoNosso() {
        ligar(servidor.dsn());

        log.error("falhou", new IllegalArgumentException("JOAQUINA"));

        esperarEventos(1);
        assertThat(servidor.tudoQueSaiu()).doesNotContain("JOAQUINA");
    }

    @Test
    void argumentoSoViraMarcadorQuandoEUmMarcadorInteiro() {
        ligar(servidor.dsn());

        log.error("falhou {}", "[ALERTA_X] " + NOME);

        assertThat(esperarEventos(1).getFirst().path("tags").has(MontadorDeEvento.TAG_MARCADOR)).isFalse();
        assertQueNadaVazou();
    }

    @Test
    void mesmoErroCemVezesViraUmEventoEOProximoTrazAContagem() {
        ligar(servidor.dsn());

        for (int i = 0; i < 100; i++) {
            falharSempreNoMesmoLugar(i);
        }
        relogio.avancar(Duration.ofMinutes(30));
        falharSempreNoMesmoLugar(100);

        List<JsonNode> eventos = esperarEventos(2);
        assertThat(eventos).extracting(evento -> evento.path("tags").path(MontadorDeEvento.TAG_SUPRIMIDOS).asText())
                .containsExactly("0", "99");
    }

    @Test
    void jobAgendadoQueFalhaGeraUmEventoComOMarcador() {
        ligar(servidor.dsn());
        ScheduledTaskRegistrar registrar = new ScheduledTaskRegistrar();
        new AgendamentoConfig().configureTasks(registrar);

        registrar.getScheduler().schedule(() -> {
            throw new IllegalStateException(CONVERSA);
        }, java.time.Instant.now());

        JsonNode evento = esperarEventos(1).getFirst();
        assertThat(evento.path("tags").path(MontadorDeEvento.TAG_MARCADOR).asText())
                .isEqualTo(AgendamentoConfig.MARCADOR_ALARME);
        assertQueNadaVazou();
        assertQueSoSairam(1);
    }

    @Test
    void alarmeSemExcecaoGeraUmEventoEWarnNaoGeraNenhum() {
        ligar(servidor.dsn());

        log.warn("[ALERTA_EXEMPLO] so aviso {}", TELEFONE);
        log.error("[ALERTA_EXEMPLO] outbox={} esgotada", TELEFONE);

        JsonNode evento = esperarEventos(1).getFirst();
        assertThat(evento.path("tags").path(MontadorDeEvento.TAG_MARCADOR).asText()).isEqualTo("[ALERTA_EXEMPLO]");
        assertThat(evento.path("message").path("formatted").asText())
                .isEqualTo("[ALERTA_EXEMPLO] outbox={} esgotada");
        assertQueNadaVazou();
        assertQueSoSairam(1);
    }

    @Test
    void clienteQueDesconectouEEcoDoHibernateSaoIgnorados() {
        ligar(servidor.dsn());

        log.error("a", new ClientAbortException());
        log.error("b", new RuntimeException(new AsyncRequestNotUsableException("fechada")));
        log.error("c", new RuntimeException(new IOException("Broken pipe")));
        LoggerFactory.getLogger("org.hibernate.engine.jdbc.spi.SqlExceptionHelper").error("Key (telefone) repetida");

        assertQueSoSairam(0);
    }

    @Test
    void erroDeConexaoSoEIgnoradoDuranteODesligamento() {
        ligar(servidor.dsn());
        log.error("antes", new RuntimeException(new ConnectException("recusada")));
        esperarEventos(1);

        captura.aoComecarODesligamento(new ContextClosedEvent(new StaticApplicationContext()));
        log.error("durante", new RuntimeException(new ConnectException("recusada")));
        log.error("durante", new RuntimeException(new SQLException("caiu", "57P01")));

        assertQueSoSairam(1);
    }

    @Test
    void semDsnNadaInicializa() {
        ligar("");

        log.error("falhou", new IllegalStateException());

        assertThat(captura.isRunning()).isFalse();
        assertThat(Sentry.isEnabled()).isFalse();
        assertThat(servidor.conexoes()).isZero();
    }

    @Test
    void dsnInvalidoSoGeraUmAvisoSemMostrarOValor() {
        List<ILoggingEvent> avisos = avisosDe(CapturaDeErros.class, () -> ligar("isto-nao-e-um-dsn"));

        assertThat(captura.isRunning()).isFalse();
        assertThat(avisos).singleElement().satisfies(aviso -> {
            assertThat(aviso.getLevel().toString()).isEqualTo("WARN");
            assertThat(aviso.getFormattedMessage()).contains("[SENTRY_DESLIGADO]").doesNotContain("isto-nao-e-um-dsn");
            assertThat(aviso.getThrowableProxy()).isNull();
        });
    }

    @Test
    void sentryForaDoArGeraUmAvisoSoENenhumEventoNovo() {
        String dsnMorto = servidor.dsn();
        servidor.close();

        List<ILoggingEvent> avisos = avisosDe(AvisoDeFalhaDoSdk.class, () -> {
            ligar(dsnMorto);
            log.error("um", new IllegalStateException());
            log.error("dois", new IllegalArgumentException());
            Sentry.flush(5_000);
        });

        assertThat(avisos).singleElement().satisfies(aviso -> {
            assertThat(aviso.getLevel().toString()).isEqualTo("WARN");
            assertThat(aviso.getFormattedMessage()).contains("[SENTRY_INDISPONIVEL]").doesNotContain("127.0.0.1", "chave");
        });
        servidor = ServidorSentryFalso.queResponde();
    }

    @Test
    void servidorQueNaoRespondeNaoAtrasaQuemLogaNemODesligamento() {
        servidor.close();
        servidor = ServidorSentryFalso.queNuncaResponde();
        ligar(servidor.dsn());
        log.error("aquecimento", new IllegalStateException());
        await().atMost(Duration.ofSeconds(5)).until(() -> servidor.conexoes() == 1);

        long inicio = System.nanoTime();
        for (int i = 0; i < 9; i++) {
            log.error("falha com modelo diferente", new IllegalStateException(new RuntimeException()));
        }
        Duration gastoLogando = Duration.ofNanos(System.nanoTime() - inicio);
        inicio = System.nanoTime();
        captura.stop();
        Duration gastoDesligando = Duration.ofNanos(System.nanoTime() - inicio);

        assertThat(gastoLogando).isLessThan(Duration.ofMillis(500));
        assertThat(gastoDesligando).isLessThan(Duration.ofMillis(2_000));
    }

    @Test
    void filtroQueLancaDescartaOEvento() {
        SentryProperties propriedades = propriedades(servidor.dsn(), "");
        FiltroDeEvento quebrado = new FiltroDeEvento(
                new ControleDeCota(relogio, propriedades), new MontadorDeEvento(propriedades), () -> {
                    throw new IllegalStateException("filtro quebrado");
                });
        ligar(servidor.dsn());
        Sentry.getCurrentScopes().getOptions().setBeforeSend(quebrado);

        log.error("falhou {}", NOME, new IllegalStateException(TELEFONE));

        Sentry.flush(5_000);
        assertThat(servidor.conexoes()).isZero();
    }

    @Test
    void eventoDeTesteSaiAoSubirQuandoPedido() {
        captura = new CapturaDeErros(propriedades(servidor.dsn(), "true"), relogio);
        captura.start();

        assertThat(esperarEventos(1).getFirst().path("tags").path(MontadorDeEvento.TAG_MARCADOR).asText())
                .isEqualTo("[ALERTA_TESTE_DO_SENTRY]");
    }

    private void ligar(String dsn) {
        captura = new CapturaDeErros(propriedades(dsn, ""), relogio);
        captura.start();
    }

    private static SentryProperties propriedades(String dsn, String eventoDeTeste) {
        return new SentryProperties(dsn, "hml", "abc1234", eventoDeTeste, Duration.ofMinutes(30), 10, 30);
    }

    private static void falharSempreNoMesmoLugar(int tentativa) {
        log.error("tentativa {} falhou", tentativa, new IllegalStateException("tentativa " + tentativa));
    }

    private List<JsonNode> esperarEventos(int quantos) {
        await().atMost(Duration.ofSeconds(10)).until(() -> servidor.eventos().size() >= quantos);
        return servidor.eventos();
    }

    /** Esvazia a fila do SDK antes de contar: sem isto, "nenhum a mais" passaria so por ter olhado cedo. */
    private void assertQueSoSairam(int quantos) {
        Sentry.flush(5_000);
        assertThat(servidor.eventos()).hasSize(quantos);
    }

    private void assertQueNadaVazou() {
        assertThat(servidor.tudoQueSaiu())
                .doesNotContain(NOME, "Joaquina", TELEFONE, "99999", CPF, CONVERSA, TOKEN, "/leads/", "already exists");
        assertThat(StreamSupport.stream(servidor.eventos().spliterator(), false)).isNotEmpty();
    }

    private static List<ILoggingEvent> avisosDe(Class<?> origem, Runnable acao) {
        var logger = (ch.qos.logback.classic.Logger) LoggerFactory.getLogger(origem);
        ListAppender<ILoggingEvent> coletor = new ListAppender<>();
        coletor.start();
        logger.addAppender(coletor);
        try {
            acao.run();
        } finally {
            logger.detachAppender(coletor);
        }
        return coletor.list;
    }
}
