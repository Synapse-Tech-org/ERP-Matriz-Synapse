package com.synapse.crm.catalogo.application.foto;

import java.time.Instant;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.StatusDaImagem;

/**
 * Uma linha de {@code produto_imagem}.
 *
 * @param miniaturas variante → chave no storage; vazio ate ficar {@code PRONTA}
 */
public record ImagemDoProduto(
        UUID id,
        UUID produtoId,
        String objeto,
        StatusDaImagem status,
        boolean principal,
        Map<String, String> miniaturas,
        Integer largura,
        Integer altura,
        String tipo,
        String motivo,
        int tentativas,
        Instant criadoEm) {

    public ImagemDoProduto {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(produtoId, "produtoId");
        Objects.requireNonNull(status, "status");
        miniaturas = miniaturas == null ? Map.of() : Map.copyOf(miniaturas);
    }

    public Optional<String> miniatura(String variante) {
        return Optional.ofNullable(miniaturas.get(variante));
    }
}
