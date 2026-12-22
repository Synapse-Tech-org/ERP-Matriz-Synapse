package com.synapse.crm.catalogo.domain;

import java.time.Instant;
import java.util.Optional;

/**
 * Porta de uma fonte externa de produtos — o ERP do cliente (desenho, secao 6). Desenhada nesta entrega,
 * implementada por adaptadores ACL em {@code infrastructure/erp/<nome>}, sempre atras de circuit breaker: o
 * payload do ERP nunca entra no dominio, so {@link ProdutoDaFonte}.
 *
 * <p>A sincronizacao concilia por {@code (fonte_id, codigo_externo)}; produto que some da fonte e desativado,
 * nunca excluido.
 */
public interface FonteDeProdutos {

    /** {@code "MANUAL"} ou {@code "ERP_<NOME>"}; vai para {@code produto_fonte.tipo}. */
    String tipo();

    /**
     * Produtos alterados na fonte a partir de {@code desde}, em paginas.
     *
     * @param cursor {@code null} na primeira pagina; depois, {@link PaginaDaFonte#proximoCursor()}
     * @param limite tamanho maximo da pagina, maior que zero
     */
    PaginaDaFonte listarAlterados(Instant desde, String cursor, int limite);

    Optional<ProdutoDaFonte> buscar(String codigoExterno);
}
