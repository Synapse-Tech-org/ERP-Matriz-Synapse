package com.synapse.crm.app.observabilidade.sentry;

import java.time.Duration;
import java.util.regex.Pattern;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Captura de erros (docs/80). {@code dsn} vazio desliga tudo. Valor fora do formato nunca derruba o backend: vira o
 * padrao.
 */
@ConfigurationProperties(prefix = "synapse.sentry")
public record SentryProperties(
        String dsn,
        String ambiente,
        String versao,
        String eventoDeTeste,
        Duration intervaloDeRepeticao,
        int limitePorHora,
        int limitePorDia) {

    static final String NAO_INFORMADO = "nao-informado";

    private static final Duration REPETICAO_PADRAO = Duration.ofMinutes(30);
    private static final int LIMITE_POR_HORA_PADRAO = 10;
    private static final int LIMITE_POR_DIA_PADRAO = 30;

    /** Codigo curto: sem espaco nem acento, para nao caber o nome de uma pessoa ou empresa. */
    private static final Pattern AMBIENTE_VALIDO = Pattern.compile("[a-z0-9][a-z0-9_-]{0,31}");
    private static final Pattern VERSAO_VALIDA = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._-]{0,63}");

    public SentryProperties {
        dsn = dsn == null ? "" : dsn.strip();
        ambiente = valorOuNaoInformado(ambiente, AMBIENTE_VALIDO);
        versao = valorOuNaoInformado(versao, VERSAO_VALIDA);
        intervaloDeRepeticao = intervaloDeRepeticao == null || !intervaloDeRepeticao.isPositive()
                ? REPETICAO_PADRAO
                : intervaloDeRepeticao;
        limitePorHora = limitePorHora < 1 ? LIMITE_POR_HORA_PADRAO : limitePorHora;
        limitePorDia = limitePorDia < 1 ? LIMITE_POR_DIA_PADRAO : limitePorDia;
    }

    boolean ligado() {
        return !dsn.isEmpty();
    }

    boolean enviarEventoDeTeste() {
        return "true".equalsIgnoreCase(eventoDeTeste);
    }

    /** O DSN nao pode aparecer em log nem em mensagem de erro de configuracao. */
    @Override
    public String toString() {
        return "SentryProperties[ligado=" + ligado() + ", ambiente=" + ambiente + ", versao=" + versao + "]";
    }

    private static String valorOuNaoInformado(String valor, Pattern formato) {
        return valor != null && formato.matcher(valor.strip()).matches() ? valor.strip() : NAO_INFORMADO;
    }
}
