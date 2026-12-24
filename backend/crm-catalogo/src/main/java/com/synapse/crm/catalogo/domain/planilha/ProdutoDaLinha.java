package com.synapse.crm.catalogo.domain.planilha;

import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;

/**
 * O que uma linha da planilha diz sobre um produto, ainda sem validar.
 *
 * @param codigo {@code null} quando a celula esta vazia ou a coluna nao foi mapeada
 * @param valores chave da coluna → texto da celula (vazio = sem valor)
 */
public record ProdutoDaLinha(int linha, String nome, String codigo, Map<String, String> valores) {

    public ProdutoDaLinha {
        nome = nome == null ? "" : nome.strip();
        codigo = codigo == null || codigo.isBlank() ? null : codigo.strip();
        valores = Map.copyOf(Objects.requireNonNull(valores, "valores"));
    }

    /** Codigo como o indice unico compara ({@code upper(codigo)}). */
    public Optional<String> codigoComparavel() {
        return Optional.ofNullable(codigo).map(c -> c.toUpperCase(Locale.ROOT));
    }
}
