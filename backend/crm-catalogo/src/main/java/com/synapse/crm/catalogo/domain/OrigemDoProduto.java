package com.synapse.crm.catalogo.domain;

/**
 * Quem criou ou mantem o produto ({@code produto.origem}). Produto {@link #ERP} tem nome, codigo e as colunas
 * de origem ERP somente leitura na API publica.
 */
public enum OrigemDoProduto {
    MANUAL,
    IMPORTACAO,
    ERP;

    public boolean somenteLeituraNaApi() {
        return this == ERP;
    }
}
