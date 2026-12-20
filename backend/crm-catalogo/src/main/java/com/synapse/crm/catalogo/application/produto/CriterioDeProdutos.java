package com.synapse.crm.catalogo.application.produto;

import java.util.List;
import java.util.Map;

import com.synapse.crm.catalogo.application.produto.FiltroDeProdutos.Foto;

/**
 * {@link FiltroDeProdutos} ja conferido contra as colunas: e o que os repositorios transformam em SQL. Sempre
 * so produtos nao excluidos.
 *
 * @param termos {@code TextoDeBusca.termos(q)}; todos precisam aparecer em {@code produto.busca}. Pergunta sem
 *     termo util (so palavras vazias ou letras soltas) nao filtra: a tela, a acao em massa e a exportacao
 *     enxergam o mesmo conjunto
 * @param contem chave → valor tipado (texto da opcao ou booleano) para {@code valores @> ...}
 */
public record CriterioDeProdutos(List<String> termos, Boolean ativo, Foto foto, Map<String, Object> contem) {

    public static final CriterioDeProdutos TODOS = new CriterioDeProdutos(List.of(), null, null, Map.of());

    public CriterioDeProdutos {
        termos = List.copyOf(termos);
        contem = Map.copyOf(contem);
    }
}
