package com.synapse.crm.catalogo.domain.planilha;

import java.util.Objects;

/**
 * Celula recusada na previa ou no processamento. Nunca carrega o conteudo da celula.
 *
 * @param indice coluna da planilha (0 = primeira); {@code null} quando o problema nao e de uma celula
 * @param coluna chave da coluna do catalogo ({@code nome}, {@code codigo}, {@code preco}...)
 * @param motivo codigo estavel: um {@link com.synapse.crm.catalogo.domain.ErroDeCampo.Motivo} ou um de
 *     {@link MotivoDaLinha}
 */
public record ErroDeCelula(Integer indice, String coluna, String motivo) {

    public ErroDeCelula {
        Objects.requireNonNull(coluna, "coluna");
        Objects.requireNonNull(motivo, "motivo");
    }
}
