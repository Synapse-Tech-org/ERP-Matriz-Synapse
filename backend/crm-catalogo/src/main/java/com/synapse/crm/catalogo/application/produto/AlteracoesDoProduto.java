package com.synapse.crm.catalogo.application.produto;

import java.math.BigDecimal;
import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;

/**
 * Diferenca campo a campo entre o produto gravado e o que vai ser gravado: alimenta o historico
 * ({@code {"preco":[10.5,12.0]}}) e a regra "campo do ERP e somente leitura" (desenho, secao 2).
 */
public final class AlteracoesDoProduto {

    private AlteracoesDoProduto() {}

    /** {@code campo → [antes, depois]}, so do que mudou; vazio se nada mudou. */
    public static Map<String, Object> entre(ProdutoGravado antes, DadosDoProduto depois) {
        Map<String, Object> mudancas = new LinkedHashMap<>();
        anotar(mudancas, ColunaDoProduto.CHAVE_NOME, antes.nome(), depois.nome());
        anotar(mudancas, ColunaDoProduto.CHAVE_CODIGO, antes.codigo(), depois.codigo());
        anotar(mudancas, "ativo", antes.ativo(), depois.ativo());
        Set<String> chaves = new LinkedHashSet<>(antes.valores().keySet());
        chaves.addAll(depois.valores().keySet());
        chaves.forEach(chave -> anotar(mudancas, chave, antes.valores().get(chave), depois.valores().get(chave)));
        return mudancas;
    }

    /**
     * Produto do ERP: nome, codigo e colunas de origem ERP nao mudam pela API publica.
     *
     * @throws FalhaDoCatalogo {@code CAMPO_DO_ERP}
     */
    public static void exigirCamposDoErpIntactos(ProdutoGravado antes, DadosDoProduto depois,
            Collection<ColunaDoProduto> colunas) {
        if (!antes.origem().somenteLeituraNaApi()) {
            return;
        }
        boolean mexeuNoErp = !mesmoValor(antes.nome(), depois.nome()) || !mesmoValor(antes.codigo(), depois.codigo())
                || colunas.stream()
                        .filter(c -> c.origem() == ColunaDoProduto.Origem.ERP && !c.ehColunaReal())
                        .anyMatch(c -> !mesmoValor(antes.valores().get(c.chave()), depois.valores().get(c.chave())));
        if (mexeuNoErp) {
            throw new FalhaDoCatalogo(Motivo.CAMPO_DO_ERP);
        }
    }

    /** Igualdade de valor gravado: numeros comparados pelo valor ({@code 12.50 == 12.5}). */
    public static boolean mesmoValor(Object a, Object b) {
        if (a instanceof Number x && b instanceof Number y) {
            return new BigDecimal(x.toString()).compareTo(new BigDecimal(y.toString())) == 0;
        }
        return Objects.equals(a, b);
    }

    private static void anotar(Map<String, Object> mudancas, String campo, Object antes, Object depois) {
        if (!mesmoValor(antes, depois)) {
            mudancas.put(campo, Arrays.asList(antes, depois));
        }
    }
}
