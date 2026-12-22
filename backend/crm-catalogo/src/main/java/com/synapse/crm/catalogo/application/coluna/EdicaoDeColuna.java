package com.synapse.crm.catalogo.application.coluna;

import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Supplier;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.ColunaInvalidaException;
import com.synapse.crm.catalogo.domain.TipoDeColuna;

/**
 * Corpo de {@code POST /colunas} e {@code PUT /colunas/{id}}. No PUT, campo ausente ({@code null}) mantem o
 * valor gravado; {@code versao} e obrigatoria.
 */
public record EdicaoDeColuna(
        Integer versao,
        String rotulo,
        TipoDeColuna tipo,
        List<String> opcoes,
        Boolean obrigatoria,
        Boolean pesquisavel,
        Boolean visivelParaIa,
        Integer largura) {

    /** Coluna nova (POST): ativa, manual, nao fixa, no fim da ordem. */
    ColunaDoProduto criar(String chave, int ordem) {
        if (tipo == null) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        return construir(() -> new ColunaDoProduto(UUID.randomUUID(), chave, rotulo, tipo, opcoes, ordem,
                Boolean.TRUE.equals(obrigatoria), Boolean.TRUE.equals(pesquisavel), !Boolean.FALSE.equals(visivelParaIa),
                largura, true, false, ColunaDoProduto.Origem.MANUAL, 0));
    }

    /** A coluna gravada com o que esta edicao muda. */
    ColunaDoProduto aplicarEm(ColunaDoProduto atual) {
        TipoDeColuna novoTipo = Objects.requireNonNullElse(tipo, atual.tipo());
        List<String> novasOpcoes = opcoes != null ? opcoes : novoTipo == atual.tipo() ? atual.opcoes() : null;
        return construir(() -> new ColunaDoProduto(atual.id(), atual.chave(),
                Objects.requireNonNullElse(rotulo, atual.rotulo()), novoTipo, novasOpcoes, atual.ordem(),
                Objects.requireNonNullElse(obrigatoria, atual.obrigatoria()),
                Objects.requireNonNullElse(pesquisavel, atual.pesquisavel()),
                Objects.requireNonNullElse(visivelParaIa, atual.visivelParaIa()),
                largura != null ? largura : atual.largura(), atual.ativa(), atual.fixa(), atual.origem(),
                atual.versao()));
    }

    static ColunaDoProduto comOrdem(ColunaDoProduto c, int ordem) {
        return new ColunaDoProduto(c.id(), c.chave(), c.rotulo(), c.tipo(), c.opcoes(), ordem, c.obrigatoria(),
                c.pesquisavel(), c.visivelParaIa(), c.largura(), c.ativa(), c.fixa(), c.origem(), c.versao());
    }

    static ColunaDoProduto comAtiva(ColunaDoProduto c, boolean ativa) {
        return new ColunaDoProduto(c.id(), c.chave(), c.rotulo(), c.tipo(), c.opcoes(), c.ordem(), c.obrigatoria(),
                c.pesquisavel(), c.visivelParaIa(), c.largura(), ativa, c.fixa(), c.origem(), c.versao());
    }

    private static ColunaDoProduto construir(Supplier<ColunaDoProduto> fabrica) {
        try {
            return fabrica.get();
        } catch (ColunaInvalidaException e) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
    }
}
