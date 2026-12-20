package com.synapse.crm.catalogo.domain;

/**
 * Ciclo de vida de uma foto de produto ({@code produto_imagem.status}, desenho secao 3.4).
 *
 * <pre>
 * AGUARDANDO ──confirmar──▶ PROCESSANDO ──job──▶ PRONTA
 *     │                          │                  │
 *     └─ &gt; 1 h ─▶ REMOVENDO      └─ invalida ─▶ RECUSADA ─ &gt; 1 h ─▶ REMOVENDO
 *                                                   └─ trocada/apagada ─▶ REMOVENDO ─▶ (linha apagada)
 * </pre>
 */
public enum StatusDaImagem {
    /** Politica de envio entregue ao navegador; o arquivo ainda nao foi confirmado. */
    AGUARDANDO,
    /** Arquivo confirmado no storage; o job gera as miniaturas. */
    PROCESSANDO,
    /** Miniaturas prontas; no maximo uma {@code principal} por produto. */
    PRONTA,
    /** Conteudo invalido ou tentativas esgotadas; o motivo vai para a tela. */
    RECUSADA,
    /** Objetos a remover do storage; a limpeza apaga a linha depois. */
    REMOVENDO
}
