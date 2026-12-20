package com.synapse.crm.catalogo.domain.planilha;

import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.OrigemDoProduto;

/**
 * Produto ja gravado com o mesmo codigo de uma linha da planilha.
 *
 * @param valores {@code produto.valores} como esta no banco (numeros como {@code BigDecimal})
 * @param importacaoId importacao que criou o produto, ou {@code null}
 * @param importacaoLinha linha que o criou, ou {@code null}
 */
public record ProdutoExistente(UUID id, String nome, String codigo, Map<String, Object> valores,
        OrigemDoProduto origem, UUID importacaoId, Integer importacaoLinha) {

    public ProdutoExistente {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(origem, "origem");
        valores = valores == null ? Map.of() : Map.copyOf(valores);
    }

    boolean criadoPor(UUID importacao, int linha) {
        return importacao.equals(importacaoId) && importacaoLinha != null && importacaoLinha == linha;
    }

    boolean criadoPor(UUID importacao) {
        return importacao.equals(importacaoId);
    }
}
