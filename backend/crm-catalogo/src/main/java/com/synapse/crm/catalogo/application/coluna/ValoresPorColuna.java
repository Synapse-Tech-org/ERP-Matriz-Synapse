package com.synapse.crm.catalogo.application.coluna;

import java.util.Collection;
import java.util.List;

import com.synapse.crm.catalogo.domain.TipoDeColuna;

/**
 * Perguntas sobre os valores de uma coluna em todos os produtos nao excluidos — o que decide se uma mudanca de
 * coluna e segura (desenho, secao 3.3). Varre a tabela: e operacao de configuracao, rara, fora da tela.
 */
public interface ValoresPorColuna {

    /** Produtos cujo valor na coluna nao cabe no tipo novo (numero e booleano cabem em texto). */
    long contarIncompativeis(String chave, TipoDeColuna novoTipo, List<String> opcoes);

    /**
     * Numero e booleano viram texto, na transacao de quem chama; cada produto convertido ganha versao e
     * {@code atualizado_em} (a IA sincroniza o valor novo).
     *
     * @return produtos convertidos
     */
    int converterParaTexto(String chave);

    long contarComOpcoes(String chave, Collection<String> opcoes);

    long contarSemValor(String chave);
}
