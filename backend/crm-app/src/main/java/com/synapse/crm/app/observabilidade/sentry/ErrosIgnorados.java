package com.synapse.crm.app.observabilidade.sentry;

import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** O que nao vale cota: cliente que foi embora, eco de biblioteca e conexao caindo porque nos estamos desligando. */
final class ErrosIgnorados {

    /** Comparadas pelo nome: sao classes do Tomcat e do Spring Web, e o filtro nao depende delas. */
    private static final Set<String> CLIENTE_DESCONECTOU =
            Set.of("ClientAbortException", "AsyncRequestNotUsableException");
    private static final String SDK = "io.sentry";

    /**
     * O Hibernate loga ERROR sem excecao (so o texto do banco, que nao pode sair) antes de lancar. Quem trata a excecao
     * decide se e erro: contar este eco duplicaria o 500 e transformaria regra de negocio em alarme.
     */
    private static final String HIBERNATE = "org.hibernate";

    private static final List<String> SQLSTATE_DE_CONEXAO = List.of("08", "57P");

    private ErrosIgnorados() {}

    static boolean ignorar(String logger, CadeiaDeCausas causas, boolean desligando) {
        return logger.startsWith(SDK)
                || (causas.vazia() && logger.startsWith(HIBERNATE))
                || causas.elos().stream().anyMatch(ErrosIgnorados::clienteDesconectou)
                || (desligando && ehErroDeConexao(causas));
    }

    private static boolean clienteDesconectou(Throwable erro) {
        String mensagem = erro.getMessage();
        return CLIENTE_DESCONECTOU.contains(erro.getClass().getSimpleName())
                || (mensagem != null && mensagem.toLowerCase(Locale.ROOT).contains("broken pipe"));
    }

    private static boolean ehErroDeConexao(CadeiaDeCausas causas) {
        boolean sqlDeConexao = causas.sqlState()
                .filter(estado -> SQLSTATE_DE_CONEXAO.stream().anyMatch(estado::startsWith))
                .isPresent();
        return sqlDeConexao
                || causas.elos().stream().anyMatch(erro -> erro instanceof SocketException
                        || erro instanceof SocketTimeoutException
                        || erro.getClass().getSimpleName().contains("Connection"));
    }
}
