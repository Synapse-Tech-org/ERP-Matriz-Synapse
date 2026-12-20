package com.synapse.crm.catalogo.application.busca;

import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TipoDeColuna;

/**
 * O recorte do catalogo que a IA enxerga: colunas ativas e visiveis para a IA (nome e codigo vao sempre, como
 * campos proprios). ColunaParaIa desativada ou escondida da IA nao aparece nem em {@code colunas} nem em
 * {@code valores}.
 */
public record ColunasParaIa(List<ColunaParaIa> colunas) {

    public record ColunaParaIa(String chave, String rotulo, TipoDeColuna tipo) {}

    public static ColunasParaIa de(Collection<ColunaDoProduto> todas) {
        return new ColunasParaIa(todas.stream()
                .filter(c -> c.guardaValor() && c.visivelParaIa())
                .map(c -> new ColunaParaIa(c.chave(), c.rotulo(), c.tipo()))
                .toList());
    }

    public Map<String, Object> filtrar(Map<String, Object> valores) {
        Set<String> chaves = colunas.stream().map(ColunaParaIa::chave).collect(Collectors.toSet());
        Map<String, Object> visiveis = new LinkedHashMap<>();
        valores.forEach((chave, valor) -> {
            if (chaves.contains(chave)) {
                visiveis.put(chave, valor);
            }
        });
        return visiveis;
    }
}
