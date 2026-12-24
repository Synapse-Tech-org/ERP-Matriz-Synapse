package com.synapse.crm.catalogo.domain;

/** Como cada linha da planilha entra no catalogo ({@code produto_importacao.modo}, CHECK da V150). */
public enum ModoDeImportacao {
    /** So cria; codigo ja cadastrado vira recusa da linha. */
    ADICIONAR,
    /** Atualiza o produto de mesmo codigo (sem diferenciar maiusculas) ou cria se nao existe. */
    ATUALIZAR_POR_CODIGO;

    public boolean exigeCodigo() {
        return this == ATUALIZAR_POR_CODIGO;
    }
}
