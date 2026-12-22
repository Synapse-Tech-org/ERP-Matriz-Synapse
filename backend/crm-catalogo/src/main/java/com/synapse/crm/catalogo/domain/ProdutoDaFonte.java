package com.synapse.crm.catalogo.domain;

import java.net.URI;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;

/**
 * Um produto como a fonte externa o descreve, ja traduzido pelo adaptador. {@code valores} ainda e bruto:
 * passa por {@link ValoresDoProduto#validar} antes de gravar, como qualquer outra entrada. Valor {@code null}
 * e descartado aqui (e "sem valor", como na API).
 *
 * @param codigoExterno identificador na fonte; unico por fonte ({@code uq_produto_fonte_externo})
 * @param codigo codigo exibido; pode faltar
 */
public record ProdutoDaFonte(
        String codigoExterno,
        String nome,
        String codigo,
        Map<String, Object> valores,
        boolean ativo,
        List<URI> fotos,
        Instant alteradoEm) {

    public static final int MAXIMO_CODIGO_EXTERNO = 120;

    public ProdutoDaFonte {
        if (codigoExterno == null || codigoExterno.isBlank() || codigoExterno.length() > MAXIMO_CODIGO_EXTERNO) {
            throw new IllegalArgumentException("codigoExterno vazio ou maior que " + MAXIMO_CODIGO_EXTERNO);
        }
        if (nome == null || nome.isBlank()) {
            throw new IllegalArgumentException("nome vazio");
        }
        Objects.requireNonNull(alteradoEm, "alteradoEm");
        valores = valores == null ? Map.of() : valores.entrySet().stream()
                .filter(e -> e.getKey() != null && e.getValue() != null)
                .collect(Collectors.toUnmodifiableMap(Map.Entry::getKey, Map.Entry::getValue));
        fotos = fotos == null ? List.of() : List.copyOf(fotos);
    }
}
