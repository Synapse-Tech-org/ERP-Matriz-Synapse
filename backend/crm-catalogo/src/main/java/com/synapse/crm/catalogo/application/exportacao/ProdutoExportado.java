package com.synapse.crm.catalogo.application.exportacao;

import java.util.Map;
import java.util.UUID;

/** @param valores {@code produto.valores} com numeros como {@code BigDecimal} */
public record ProdutoExportado(UUID id, String nomeOrdem, String nome, String codigo, Map<String, Object> valores,
        boolean ativo) {

    public ProdutoExportado {
        valores = valores == null ? Map.of() : Map.copyOf(valores);
    }
}
