package com.synapse.crm.catalogo.application.produto;

import java.util.Map;

/**
 * Corpo de {@code POST} e {@code PUT} de produto. {@code versao} so vale no PUT (concorrencia otimista).
 *
 * @param ativo {@code null} = ativo
 */
public record EntradaDoProduto(Integer versao, String nome, String codigo, Map<String, Object> valores, Boolean ativo) {

    public EntradaDoProduto {
        valores = valores == null ? Map.of() : valores;
    }

    public boolean ativoOuPadrao() {
        return ativo == null || ativo;
    }
}
