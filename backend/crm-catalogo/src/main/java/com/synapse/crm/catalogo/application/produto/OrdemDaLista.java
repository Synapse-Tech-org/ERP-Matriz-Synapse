package com.synapse.crm.catalogo.application.produto;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;

/**
 * Ordenacoes da lista, cada uma com indice proprio na V150 (ordenar por coluna dinamica fica fora: custaria
 * um indice por coluna). O desempate e sempre o {@code id}, no mesmo sentido.
 */
public enum OrdemDaLista {
    NOME("nome", false),
    NOME_DESC("-nome", true),
    ATUALIZADO("atualizado", false),
    ATUALIZADO_DESC("-atualizado", true);

    private final String parametro;
    private final boolean decrescente;

    OrdemDaLista(String parametro, boolean decrescente) {
        this.parametro = parametro;
        this.decrescente = decrescente;
    }

    /** {@code nome|-nome|atualizado|-atualizado}; ausente = {@link #NOME}; outro → 400. */
    public static OrdemDaLista de(String parametro) {
        if (parametro == null || parametro.isBlank()) {
            return NOME;
        }
        for (OrdemDaLista ordem : values()) {
            if (ordem.parametro.equals(parametro.strip())) {
                return ordem;
            }
        }
        throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
    }

    public String parametro() {
        return parametro;
    }

    public boolean decrescente() {
        return decrescente;
    }

    public boolean porNome() {
        return this == NOME || this == NOME_DESC;
    }
}
