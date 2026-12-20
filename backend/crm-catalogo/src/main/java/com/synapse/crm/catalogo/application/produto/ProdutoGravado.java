package com.synapse.crm.catalogo.application.produto;

import java.time.Instant;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.OrigemDoProduto;

/**
 * Um produto como esta no banco, ja sem {@code busca}. {@code valores} e o JSONB inteiro, inclusive de colunas
 * desativadas — quem apresenta filtra.
 *
 * @param miniatura chave da variante {@code p} da imagem principal; {@code null} sem foto
 * @param excluidoEm {@code null} enquanto nao excluido
 */
public record ProdutoGravado(
        UUID id,
        String nome,
        String nomeOrdem,
        String codigo,
        Map<String, Object> valores,
        boolean ativo,
        OrigemDoProduto origem,
        int versao,
        String miniatura,
        Instant atualizadoEm,
        Instant excluidoEm) {

    public ProdutoGravado {
        Objects.requireNonNull(id, "id");
        valores = valores == null ? Map.of() : Collections.unmodifiableMap(new LinkedHashMap<>(valores));
    }

    public boolean excluido() {
        return excluidoEm != null;
    }
}
