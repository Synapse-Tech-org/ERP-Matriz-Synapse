package com.synapse.crm.app.observabilidade.sentry;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

/** Leitura da excecao e das causas, da mais externa para a raiz, sem ciclo e com profundidade maxima. */
final class CadeiaDeCausas {

    static final String PACOTE_NOSSO = "com.synapse.";

    private static final int PROFUNDIDADE_MAXIMA = 10;
    private static final Pattern SQLSTATE_VALIDO = Pattern.compile("[0-9A-Z]{5}");

    private final List<Throwable> elos;

    private CadeiaDeCausas(List<Throwable> elos) {
        this.elos = elos;
    }

    /** {@code erro} nulo (log sem excecao) resulta em cadeia vazia. */
    static CadeiaDeCausas de(Throwable erro) {
        Set<Throwable> vistos = Collections.newSetFromMap(new IdentityHashMap<>());
        List<Throwable> elos = new ArrayList<>();
        for (Throwable atual = erro;
                atual != null && elos.size() < PROFUNDIDADE_MAXIMA && vistos.add(atual);
                atual = atual.getCause()) {
            elos.add(atual);
        }
        return new CadeiaDeCausas(List.copyOf(elos));
    }

    boolean vazia() {
        return elos.isEmpty();
    }

    List<Throwable> elos() {
        return elos;
    }

    Optional<String> sqlState() {
        return elos.stream()
                .filter(SQLException.class::isInstance)
                .map(erro -> ((SQLException) erro).getSQLState())
                .filter(estado -> estado != null && SQLSTATE_VALIDO.matcher(estado).matches())
                .findFirst();
    }

    /** Primeira linha escrita por nos, comecando pela excecao externa. Proxies gerados pelo Spring nao contam. */
    Optional<StackTraceElement> primeiraLinhaNossa() {
        return elos.stream()
                .flatMap(erro -> Arrays.stream(erro.getStackTrace()))
                .filter(CadeiaDeCausas::ehNossa)
                .findFirst();
    }

    static boolean ehNossa(StackTraceElement linha) {
        return linha.getClassName().startsWith(PACOTE_NOSSO) && !linha.getClassName().contains("$$");
    }
}
