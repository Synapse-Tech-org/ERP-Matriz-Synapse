package com.synapse.crm.catalogo.domain;

import java.util.List;
import java.util.Optional;

/**
 * Uma pagina de {@link FonteDeProdutos#listarAlterados}. Sem proximo cursor, a rodada terminou.
 *
 * @param proximoCursor opaco para o catalogo; {@code null} na ultima pagina
 */
public record PaginaDaFonte(List<ProdutoDaFonte> itens, String proximoCursor) {

    public PaginaDaFonte {
        itens = itens == null ? List.of() : List.copyOf(itens);
        if (proximoCursor != null && proximoCursor.isBlank()) {
            throw new IllegalArgumentException("proximoCursor em branco: use null para a ultima pagina");
        }
    }

    public static PaginaDaFonte ultima(List<ProdutoDaFonte> itens) {
        return new PaginaDaFonte(itens, null);
    }

    public Optional<String> proximo() {
        return Optional.ofNullable(proximoCursor);
    }

    public boolean fim() {
        return proximoCursor == null;
    }
}
