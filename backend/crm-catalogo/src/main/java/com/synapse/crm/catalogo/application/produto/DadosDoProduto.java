package com.synapse.crm.catalogo.application.produto;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.ErroDeCampo;
import com.synapse.crm.catalogo.domain.TextoDeBusca;
import com.synapse.crm.catalogo.domain.ValoresDoProduto;

/**
 * O que se grava num produto, ja validado contra as colunas e com {@code nome_ordem} e {@code busca}
 * calculados — a unica forma de montar um INSERT/UPDATE de produto. A importacao (frente C) usa o mesmo
 * {@link #preparar}.
 *
 * @param versaoBusca versao do catalogo lida <b>antes</b> das colunas: se uma coluna mudar no meio, o produto
 *     fica com versao antiga e o job de reindexacao o refaz
 */
public record DadosDoProduto(
        String nome, String nomeOrdem, String codigo, Map<String, Object> valores, boolean ativo, String busca,
        int versaoBusca) {

    public static final int MAXIMO_NOME = 200;
    public static final int MAXIMO_CODIGO = 60;

    public DadosDoProduto {
        valores = Collections.unmodifiableMap(new LinkedHashMap<>(valores));
    }

    /**
     * Valida a entrada e mescla os valores de colunas desativadas (ou que nao existem mais) que o produto ja
     * tinha: desativar coluna preserva o valor, e a tela nao os envia.
     *
     * @param anteriores {@code valores} gravados; vazio na criacao
     * @throws FalhaDoCatalogo {@code VALORES_INVALIDOS} com {@code erros}
     */
    public static DadosDoProduto preparar(EntradaDoProduto entrada, Collection<ColunaDoProduto> colunas,
            Map<String, Object> anteriores, int versaoBusca) {
        List<ErroDeCampo> erros = new ArrayList<>();
        String nome = texto(entrada.nome());
        String codigo = texto(entrada.codigo());
        if (nome == null) {
            erros.add(new ErroDeCampo(ColunaDoProduto.CHAVE_NOME, ErroDeCampo.Motivo.OBRIGATORIO));
        } else if (nome.length() > MAXIMO_NOME) {
            erros.add(new ErroDeCampo(ColunaDoProduto.CHAVE_NOME, ErroDeCampo.Motivo.TEXTO_GRANDE_DEMAIS));
        }
        if (codigo != null && codigo.length() > MAXIMO_CODIGO) {
            erros.add(new ErroDeCampo(ColunaDoProduto.CHAVE_CODIGO, ErroDeCampo.Motivo.TEXTO_GRANDE_DEMAIS));
        }
        ValoresDoProduto.Validacao validacao = ValoresDoProduto.validar(entrada.valores(), colunas);
        erros.addAll(validacao.erros());
        if (!erros.isEmpty()) {
            throw new FalhaDoCatalogo(Motivo.VALORES_INVALIDOS, Map.of("erros", erros));
        }
        Map<String, Object> valores = mesclar(validacao.valores().comoMapa(), anteriores, colunas);
        return new DadosDoProduto(nome, TextoDeBusca.normalizar(nome), codigo, valores, entrada.ativoOuPadrao(),
                TextoDeBusca.montar(nome, codigo, valores, colunas), versaoBusca);
    }

    private static Map<String, Object> mesclar(Map<String, Object> validos, Map<String, Object> anteriores,
            Collection<ColunaDoProduto> colunas) {
        Set<String> editaveis = colunas.stream()
                .filter(ColunaDoProduto::guardaValor)
                .map(ColunaDoProduto::chave)
                .collect(Collectors.toSet());
        Map<String, Object> valores = new LinkedHashMap<>(validos);
        anteriores.forEach((chave, valor) -> {
            if (!editaveis.contains(chave)) {
                valores.putIfAbsent(chave, valor);
            }
        });
        return valores;
    }

    private static String texto(String valor) {
        return valor == null || valor.isBlank() ? null : valor.strip();
    }
}
