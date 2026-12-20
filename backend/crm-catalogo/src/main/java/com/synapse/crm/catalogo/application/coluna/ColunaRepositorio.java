package com.synapse.crm.catalogo.application.coluna;

import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.ColunaDoProduto;

/** Porta de {@code produto_coluna}. Escrita exige transacao do caso de uso. */
public interface ColunaRepositorio {

    /** Todas: ativas primeiro, depois por {@code ordem}. Sao no maximo algumas dezenas. */
    List<ColunaDoProduto> todas();

    Optional<ColunaDoProduto> buscar(UUID id);

    /** Ocupadas por qualquer coluna, ativa ou nao. */
    Set<String> chaves();

    int contarAtivas();

    int proximaOrdem();

    /** @return a coluna gravada, com {@code versao} 0 */
    ColunaDoProduto inserir(ColunaDoProduto coluna);

    /**
     * Grava tudo o que e editavel ({@code rotulo, tipo, opcoes, ordem, obrigatoria, pesquisavel, visivelParaIa,
     * largura, ativa}) se a versao bate.
     *
     * @return vazio se outra pessoa gravou antes
     */
    Optional<ColunaDoProduto> atualizar(ColunaDoProduto coluna, int versaoEsperada);
}
