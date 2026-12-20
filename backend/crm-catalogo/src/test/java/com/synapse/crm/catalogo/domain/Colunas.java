package com.synapse.crm.catalogo.domain;

import java.util.List;
import java.util.UUID;

/** Fabrica de colunas para os testes do dominio. */
final class Colunas {

    private Colunas() {}

    static ColunaDoProduto coluna(String chave, TipoDeColuna tipo) {
        return coluna(chave, tipo, 100, List.of());
    }

    static ColunaDoProduto coluna(String chave, TipoDeColuna tipo, int ordem, List<String> opcoes) {
        return new ColunaDoProduto(UUID.randomUUID(), chave, "Rotulo " + chave, tipo, opcoes, ordem, false, false,
                true, null, true, false, ColunaDoProduto.Origem.MANUAL, 0);
    }

    static ColunaDoProduto obrigatoria(String chave, TipoDeColuna tipo) {
        ColunaDoProduto c = coluna(chave, tipo);
        return new ColunaDoProduto(c.id(), c.chave(), c.rotulo(), c.tipo(), c.opcoes(), c.ordem(), true,
                c.pesquisavel(), c.visivelParaIa(), c.largura(), c.ativa(), c.fixa(), c.origem(), c.versao());
    }

    static ColunaDoProduto pesquisavel(String chave, TipoDeColuna tipo, int ordem) {
        ColunaDoProduto c = coluna(chave, tipo, ordem, tipo == TipoDeColuna.LISTA ? List.of("Azul") : List.of());
        return new ColunaDoProduto(c.id(), c.chave(), c.rotulo(), c.tipo(), c.opcoes(), c.ordem(), c.obrigatoria(),
                true, c.visivelParaIa(), c.largura(), c.ativa(), c.fixa(), c.origem(), c.versao());
    }

    static ColunaDoProduto inativa(ColunaDoProduto c) {
        return new ColunaDoProduto(c.id(), c.chave(), c.rotulo(), c.tipo(), c.opcoes(), c.ordem(), c.obrigatoria(),
                c.pesquisavel(), c.visivelParaIa(), c.largura(), false, c.fixa(), c.origem(), c.versao());
    }

    /** As cinco colunas que a V150 cria. */
    static List<ColunaDoProduto> padrao() {
        return List.of(
                fixa("nome", TipoDeColuna.TEXTO, 10, true),
                fixa("codigo", TipoDeColuna.TEXTO, 20, false),
                coluna("preco", TipoDeColuna.MOEDA, 30, List.of()),
                pesquisavel("descricao", TipoDeColuna.TEXTO_LONGO, 40),
                coluna("estoque", TipoDeColuna.NUMERO, 50, List.of()));
    }

    private static ColunaDoProduto fixa(String chave, TipoDeColuna tipo, int ordem, boolean obrigatoria) {
        return new ColunaDoProduto(UUID.randomUUID(), chave, chave, tipo, List.of(), ordem, obrigatoria, true, true,
                null, true, true, ColunaDoProduto.Origem.MANUAL, 0);
    }
}
