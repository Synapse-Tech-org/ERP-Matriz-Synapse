package com.synapse.crm.catalogo.application.produto;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;

/** As duas recusas que todo caso de uso de um produto repete: 404 e 409 com o item atual. */
@Component
class ProdutoExistente {

    private final ProdutoRepositorio produtos;
    private final ApresentacaoDoProduto apresentacao;

    ProdutoExistente(ProdutoRepositorio produtos, ApresentacaoDoProduto apresentacao) {
        this.produtos = produtos;
        this.apresentacao = apresentacao;
    }

    /** @throws FalhaDoCatalogo {@code NAO_ENCONTRADO} se nao existe ou esta excluido */
    ProdutoGravado exigir(UUID id) {
        return produtos.buscar(id)
                .filter(p -> !p.excluido())
                .orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
    }

    /** 409 {@code CONFLITO_DE_VERSAO} com {@code atual}; 404 se o produto sumiu no meio. */
    FalhaDoCatalogo conflito(UUID id, Collection<ColunaDoProduto> colunas) {
        ProdutoGravado atual = exigir(id);
        return new FalhaDoCatalogo(Motivo.CONFLITO_DE_VERSAO, Map.of("atual", apresentacao.ver(atual, colunas)));
    }

    /** Versao da requisicao diferente da gravada → 409 ja, sem tentar gravar. */
    void exigirVersao(ProdutoGravado gravado, Integer versao, Collection<ColunaDoProduto> colunas) {
        if (versao == null) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        if (gravado.versao() != versao) {
            throw new FalhaDoCatalogo(Motivo.CONFLITO_DE_VERSAO,
                    Map.of("atual", apresentacao.ver(gravado, colunas)));
        }
    }
}
