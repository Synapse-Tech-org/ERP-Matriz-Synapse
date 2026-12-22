package com.synapse.crm.catalogo.application.produto;

import java.util.List;

/** @param proximoCursor {@code null} na ultima pagina */
public record PaginaDeProdutos(List<ProdutoVisto> itens, String proximoCursor) {

    public PaginaDeProdutos {
        itens = List.copyOf(itens);
    }
}
