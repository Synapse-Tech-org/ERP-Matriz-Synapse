package com.synapse.crm.app.observabilidade.sentry;

import java.time.Clock;
import java.time.Duration;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.LoggerContext;
import io.sentry.Sentry;
import io.sentry.SentryLevel;
import io.sentry.SentryOptions;
import io.sentry.logback.SentryAppender;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * Liga a captura de erros (docs/80). A unica fonte e o log de nivel ERROR: excecao nao tratada de requisicao, job e
 * alarme ja passam por la, e outro ponto de captura geraria evento duplicado.
 *
 * <p>Sobe antes dos demais {@code SmartLifecycle} e para depois deles. Um boot que falha antes disso (migration, bean)
 * nao envia nada, de proposito: o Swarm reinicia o container em ciclo, a conta da cota zera a cada processo e a cota de
 * todos os clientes iria embora numa noite.
 */
@Component
class CapturaDeErros implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(CapturaDeErros.class);

    private static final int FILA_MAXIMA = 30;
    private static final int PRAZO_DE_REDE_MS = 3_000;
    private static final long PRAZO_DE_ESVAZIAMENTO_MS = 1_000;
    private static final long PRAZO_DE_FECHAMENTO_MS = 300;
    private static final Duration PRAZO_TOTAL_DE_DESLIGAMENTO = Duration.ofMillis(1_800);

    /** Sufixo que o proprio SentryAppender entende como "nao inicialize o SDK". */
    private static final String DSN_QUE_NAO_INICIALIZA = "INICIALIZADO_POR_CODIGO_IS_UNDEFINED";

    private final SentryProperties propriedades;
    private final Clock relogio;
    private volatile SentryAppender appender;
    private volatile boolean desligando;

    CapturaDeErros(SentryProperties propriedades, Clock relogio) {
        this.propriedades = propriedades;
        this.relogio = relogio;
    }

    @Override
    public void start() {
        if (!propriedades.ligado()) {
            return;
        }
        desligando = false;
        try {
            Sentry.init(opcoes());
            appender = ligarAoLoggerRaiz();
        } catch (RuntimeException | LinkageError erro) {
            // Sem a excecao: a mensagem do SDK pode conter o DSN.
            log.warn("[SENTRY_DESLIGADO] configuracao recusada ({}); confira SYNAPSE_SENTRY_DSN. O CRM segue normal.",
                    erro.getClass().getSimpleName());
            return;
        }
        log.info("[SENTRY_LIGADO] captura de erros ativa; ambiente={} versao={}",
                propriedades.ambiente(), propriedades.versao());
        if (propriedades.enviarEventoDeTeste()) {
            log.error("[ALERTA_TESTE_DO_SENTRY] evento de teste pedido por SYNAPSE_SENTRY_EVENTO_DE_TESTE");
        }
    }

    @EventListener
    void aoComecarODesligamento(ContextClosedEvent evento) {
        desligando = true;
    }

    @Override
    public void stop() {
        desligarDoLoggerRaiz();
        // O fechamento do SDK soma varios prazos internos; o teto e garantido aqui.
        Thread fechamento = Thread.ofPlatform().daemon().name("sentry-fechamento").start(Sentry::close);
        try {
            fechamento.join(PRAZO_TOTAL_DE_DESLIGAMENTO);
        } catch (InterruptedException interrompido) {
            Thread.currentThread().interrupt();
        }
    }

    @Override
    public boolean isRunning() {
        return appender != null;
    }

    @Override
    public int getPhase() {
        return Integer.MIN_VALUE;
    }

    private SentryOptions opcoes() {
        SentryOptions opcoes = new SentryOptions();
        opcoes.setDsn(propriedades.dsn());
        opcoes.setGlobalHubMode(true); // Um escopo so: nada fica guardado por thread de requisicao.
        opcoes.setEnvironment(propriedades.ambiente());
        opcoes.setRelease(propriedades.versao());
        opcoes.setBeforeSend(new FiltroDeEvento(
                new ControleDeCota(relogio, propriedades), new MontadorDeEvento(propriedades), () -> desligando));
        // SENTRY_DSN, sentry.properties e afins ficam fora: o SDK so aceita o que esta aqui.
        opcoes.setEnableExternalConfiguration(false);
        desligarColetasAutomaticas(opcoes);
        limitarFilaEPrazos(opcoes);
        opcoes.setLogger(new AvisoDeFalhaDoSdk(relogio));
        opcoes.setDiagnosticLevel(SentryLevel.ERROR);
        opcoes.setDebug(true); // Sem isto o SDK nao chama o logger acima.
        return opcoes;
    }

    private static void desligarColetasAutomaticas(SentryOptions opcoes) {
        opcoes.getIntegrations().clear();
        opcoes.setEnableUncaughtExceptionHandler(false);
        opcoes.setEnableShutdownHook(false);
        opcoes.setMaxBreadcrumbs(0);
        opcoes.setSendDefaultPii(false);
        opcoes.setAttachServerName(false);
        opcoes.setAttachThreads(false);
        opcoes.setAttachStacktrace(false);
        opcoes.setSendModules(false);
        opcoes.setSendClientReports(false);
        opcoes.setEnableBackpressureHandling(false);
        opcoes.getLogs().setEnabled(false);
        opcoes.getMetrics().setEnabled(false);
    }

    private static void limitarFilaEPrazos(SentryOptions opcoes) {
        opcoes.setMaxQueueSize(FILA_MAXIMA);
        opcoes.setConnectionTimeoutMillis(PRAZO_DE_REDE_MS);
        opcoes.setReadTimeoutMillis(PRAZO_DE_REDE_MS);
        opcoes.setShutdownTimeoutMillis(PRAZO_DE_ESVAZIAMENTO_MS);
        opcoes.setFlushTimeoutMillis(PRAZO_DE_FECHAMENTO_MS);
    }

    private static SentryAppender ligarAoLoggerRaiz() {
        // Ao iniciar, o appender tenta inicializar o SDK de novo lendo SENTRY_DSN do ambiente, sem o nosso filtro.
        SentryOptions semInicializacao = new SentryOptions();
        semInicializacao.setDsn(DSN_QUE_NAO_INICIALIZA);

        LoggerContext contexto = (LoggerContext) LoggerFactory.getILoggerFactory();
        SentryAppender novo = new SentryAppender();
        novo.setName("SENTRY");
        novo.setContext(contexto);
        novo.setOptions(semInicializacao);
        novo.setMinimumEventLevel(Level.ERROR);
        novo.setMinimumBreadcrumbLevel(Level.OFF);
        novo.setMinimumLevel(Level.OFF);
        novo.start();
        contexto.getLogger(Logger.ROOT_LOGGER_NAME).addAppender(novo);
        return novo;
    }

    private void desligarDoLoggerRaiz() {
        SentryAppender atual = appender;
        appender = null;
        if (atual != null) {
            ((LoggerContext) LoggerFactory.getILoggerFactory()).getLogger(Logger.ROOT_LOGGER_NAME).detachAppender(atual);
            atual.stop();
        }
    }
}
