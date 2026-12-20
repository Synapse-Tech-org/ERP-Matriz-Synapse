package com.synapse.crm.catalogo.domain;

/**
 * Tipo de uma coluna do catalogo. O nome e o que se grava em {@code produto_coluna.tipo} (CHECK da V150):
 * renomear exige migration.
 */
public enum TipoDeColuna {
    /** Texto curto, ate 500 caracteres. */
    TEXTO,
    /** Texto longo, ate 5.000 caracteres. */
    TEXTO_LONGO,
    /** Numero decimal, gravado como numero JSON. */
    NUMERO,
    /** Dinheiro: escala 2, de 0 a 999.999.999,99. */
    MOEDA,
    /** Booleano JSON. */
    SIM_NAO,
    /** Uma das {@code opcoes} da coluna. */
    LISTA,
    /** Endereco {@code http(s)://}, ate 2.000 caracteres. */
    URL;

    public boolean aceitaOpcoes() {
        return this == LISTA;
    }
}
