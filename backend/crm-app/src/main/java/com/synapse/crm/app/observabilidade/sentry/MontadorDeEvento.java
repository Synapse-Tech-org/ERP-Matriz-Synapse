package com.synapse.crm.app.observabilidade.sentry;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.List;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

import ch.qos.logback.classic.spi.ILoggingEvent;
import io.sentry.SentryEvent;
import io.sentry.SentryLevel;
import io.sentry.protocol.Message;
import io.sentry.protocol.SentryException;
import io.sentry.protocol.SentryStackFrame;
import io.sentry.protocol.SentryStackTrace;

/**
 * Monta, do zero, o unico evento que pode sair do servidor (docs/80). E uma lista do que VAI: campo que nao aparece
 * nesta classe nao existe no envio. O CRM guarda conversa de paciente, telefone e CPF; na duvida, o detalhe se perde.
 */
class MontadorDeEvento {

    static final String TAG_MARCADOR = "marcador";
    static final String TAG_SQLSTATE = "sqlstate";
    static final String TAG_SUPRIMIDOS = "ocorrencias_suprimidas";
    static final String TEXTO_DE_BIBLIOTECA = "Erro registrado por biblioteca (texto omitido)";

    private static final int LINHAS_POR_EXCECAO = 200;

    /** Codigo nosso, como TELEFONE_INVALIDO. Exige "_": sem ele, um nome proprio em maiusculas passaria. */
    private static final Pattern CODIGO_NOSSO = Pattern.compile("(?=[^_]*_)[A-Z][A-Z0-9_]{2,79}");
    private static final Pattern MARCADOR = Pattern.compile("\\[ALERTA_[A-Z0-9_]{1,60}]");

    private final SentryProperties propriedades;

    MontadorDeEvento(SentryProperties propriedades) {
        this.propriedades = propriedades;
    }

    SentryEvent montar(ILoggingEvent registro, CadeiaDeCausas causas, int suprimidos) {
        SentryEvent evento = new SentryEvent();
        evento.setTimestamp(Date.from(registro.getInstant()));
        evento.setLevel(SentryLevel.ERROR);
        evento.setPlatform("java");
        evento.setLogger(registro.getLoggerName());
        evento.setEnvironment(propriedades.ambiente());
        evento.setRelease(propriedades.versao());
        evento.setMessage(mensagem(textoModelo(registro)));
        evento.setTag(TAG_SUPRIMIDOS, Integer.toString(suprimidos));
        marcador(registro).ifPresent(marcador -> evento.setTag(TAG_MARCADOR, marcador));
        causas.sqlState().ifPresent(estado -> evento.setTag(TAG_SQLSTATE, estado));
        if (causas.vazia()) {
            evento.setFingerprints(List.of(registro.getLoggerName(), textoModelo(registro)));
        } else {
            evento.setExceptions(excecoes(causas));
        }
        return evento;
    }

    /**
     * Modelo do log, com os {@code {}} vazios. So de logger nosso: biblioteca costuma passar o texto ja formatado, com o
     * dado dentro (Hibernate e Tomcat fazem isso). Os nossos modelos sao constantes, conferidas por
     * {@code ModelosDeLogDeErroTest}.
     */
    static String textoModelo(ILoggingEvent registro) {
        boolean nosso = registro.getLoggerName().startsWith(CadeiaDeCausas.PACOTE_NOSSO);
        return nosso && registro.getMessage() != null ? registro.getMessage() : TEXTO_DE_BIBLIOTECA;
    }

    /** O marcador vem no modelo ou como argumento; do argumento so sai o texto que E um marcador, por inteiro. */
    private static Optional<String> marcador(ILoggingEvent registro) {
        Matcher noModelo = MARCADOR.matcher(textoModelo(registro));
        if (noModelo.find()) {
            return Optional.of(noModelo.group());
        }
        Object[] argumentos = registro.getArgumentArray();
        return Stream.of(argumentos == null ? new Object[0] : argumentos)
                .filter(String.class::isInstance)
                .map(String.class::cast)
                .filter(texto -> MARCADOR.matcher(texto).matches())
                .findFirst();
    }

    private static Message mensagem(String modelo) {
        Message mensagem = new Message();
        mensagem.setFormatted(modelo);
        return mensagem;
    }

    /** O Sentry espera a causa raiz primeiro. */
    private static List<SentryException> excecoes(CadeiaDeCausas causas) {
        List<SentryException> excecoes = new ArrayList<>(causas.elos().stream().map(MontadorDeEvento::excecao).toList());
        Collections.reverse(excecoes);
        return excecoes;
    }

    private static SentryException excecao(Throwable erro) {
        SentryException excecao = new SentryException();
        String classe = erro.getClass().getName();
        int fimDoPacote = classe.lastIndexOf('.');
        excecao.setType(classe.substring(fimDoPacote + 1));
        excecao.setModule(fimDoPacote < 0 ? null : classe.substring(0, fimDoPacote));
        excecao.setValue(codigoNosso(erro.getMessage()));
        excecao.setStacktrace(new SentryStackTrace(linhas(erro)));
        return excecao;
    }

    private static String codigoNosso(String mensagem) {
        return mensagem != null && CODIGO_NOSSO.matcher(mensagem).matches() ? mensagem : "";
    }

    /** O Sentry espera a chamada mais antiga primeiro. */
    private static List<SentryStackFrame> linhas(Throwable erro) {
        List<SentryStackFrame> linhas = new ArrayList<>(Arrays.stream(erro.getStackTrace())
                .limit(LINHAS_POR_EXCECAO)
                .map(MontadorDeEvento::linha)
                .toList());
        Collections.reverse(linhas);
        return linhas;
    }

    private static SentryStackFrame linha(StackTraceElement elemento) {
        SentryStackFrame linha = new SentryStackFrame();
        linha.setModule(elemento.getClassName());
        linha.setFunction(elemento.getMethodName());
        linha.setFilename(elemento.getFileName());
        if (elemento.getLineNumber() >= 0) {
            linha.setLineno(elemento.getLineNumber());
        }
        linha.setInApp(CadeiaDeCausas.ehNossa(elemento));
        return linha;
    }
}
