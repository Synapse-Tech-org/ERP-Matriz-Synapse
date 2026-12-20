package com.synapse.crm.catalogo.application.busca;

/**
 * {@code catalogo_estado.versao_busca}: sobe quando muda o que entra em {@code produto.busca} (coluna passou a
 * ser pesquisavel ou deixou de ser, foi desativada ou reativada). O job de reindexacao recalcula, em lotes,
 * todo produto com {@code versao_busca} menor.
 */
public interface EstadoDaBusca {

    int versaoAtual();

    /** @return a versao nova */
    int avancar();
}
