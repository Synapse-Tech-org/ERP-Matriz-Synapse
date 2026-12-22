package com.synapse.crm.catalogo.domain.planilha;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * O que fazer com uma linha da planilha. Selado: uma decisao nova quebra o {@code switch} de quem grava.
 */
public sealed interface DecisaoDaLinha {

    int linha();

    /** Produto novo ({@code origem = IMPORTACAO}). */
    record Criar(int linha, String nome, String codigo, Map<String, Object> valores) implements DecisaoDaLinha {

        public Criar {
            valores = Map.copyOf(valores);
        }
    }

    /**
     * Produto existente que muda.
     *
     * @param codigo o codigo gravado (nao muda: e a chave do casamento)
     * @param valores {@code valores} completo depois da mudanca (inclui o que a planilha nao tocou)
     * @param alteracoes chave → {@code [antes, depois]}, so do que mudou; vai para {@code produto_evento}
     */
    record Atualizar(int linha, UUID produtoId, String nome, String codigo, Map<String, Object> valores,
            Map<String, List<Object>> alteracoes) implements DecisaoDaLinha {

        public Atualizar {
            valores = Map.copyOf(valores);
            alteracoes = Map.copyOf(alteracoes);
        }
    }

    /** Linha recusada; o motivo vai para {@code produto_importacao_recusa}. */
    record Recusar(int linha, List<ErroDeCelula> erros) implements DecisaoDaLinha {

        public Recusar {
            erros = List.copyOf(erros);
        }
    }

    /** Nada a gravar: a linha ja foi aplicada por esta importacao ou nao muda nada. */
    record SemEfeito(int linha) implements DecisaoDaLinha {}
}
