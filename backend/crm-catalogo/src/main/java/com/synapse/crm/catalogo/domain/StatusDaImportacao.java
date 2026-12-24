package com.synapse.crm.catalogo.domain;

/** Ciclo da importacao de planilha ({@code produto_importacao.status}, CHECK da V150). */
public enum StatusDaImportacao {
    ENVIADA,
    ANALISADA,
    PROCESSANDO,
    CONCLUIDA,
    FALHOU,
    CANCELADA;

    /** Terminou: nada mais muda nesta importacao. */
    public boolean encerrada() {
        return this == CONCLUIDA || this == FALHOU || this == CANCELADA;
    }
}
