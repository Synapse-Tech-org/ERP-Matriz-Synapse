package com.synapse.crm.catalogo.application.foto;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Porta de {@code produto_imagem} (e dos efeitos da foto em {@code produto} e {@code produto_evento}). Cada metodo e
 * uma transacao curta no pool geral; nenhum segura conexao durante chamada ao storage — quem chama faz o storage
 * antes ou depois.
 */
public interface ImagensDoProdutoRepositorio {

    /** Produto existe e nao foi excluido. */
    boolean produtoDisponivel(UUID produtoId);

    /** Envios pedidos e ainda nao confirmados ({@code AGUARDANDO}) do produto. */
    int aguardando(UUID produtoId);

    void criarAguardando(UUID imagemId, UUID produtoId, String objeto, String tipo, long bytes);

    Optional<ImagemDoProduto> buscar(UUID produtoId, UUID imagemId);

    /** {@code AGUARDANDO → PROCESSANDO}; {@code false} se outra requisicao ja mudou o status. */
    boolean marcarProcessando(UUID imagemId, long bytes);

    /** {@code AGUARDANDO|PROCESSANDO → RECUSADA}; {@code false} se ja estava em outro status. */
    boolean recusar(UUID imagemId, String motivo);

    /** A foto {@code PRONTA} e {@code principal} do produto. */
    Optional<ImagemDoProduto> principal(UUID produtoId);

    /** A tentativa mais recente que a tela acompanha: {@code PROCESSANDO}, {@code RECUSADA} ou a principal. */
    Optional<ImagemDoProduto> ultimaTentativa(UUID produtoId);

    /**
     * Toda imagem do produto vai para {@code REMOVENDO}, {@code imagem_principal_id} vira nulo e, se havia principal,
     * entra o evento {@code FOTO}.
     *
     * @return quantas imagens foram marcadas
     */
    int removerTodas(UUID produtoId, UUID atorId);

    // ---- job ---------------------------------------------------------------------------------

    /**
     * Ate {@code limite} imagens {@code PROCESSANDO} com lease vencido e tentativas sobrando, com
     * {@code FOR UPDATE SKIP LOCKED}: gasta uma tentativa e segura o lease por {@code lease}.
     */
    List<ImagemDoProduto> reivindicar(int limite, Duration lease, int maximoDeTentativas);

    /**
     * Devolve a reivindicacao: outra rodada so pega depois de {@code espera}.
     *
     * @param devolverTentativa {@code true} quando a culpa nao foi da imagem (storage fora, fila cheia)
     */
    void adiar(UUID imagemId, Duration espera, boolean devolverTentativa);

    /**
     * Fecha uma imagem processada, numa transacao com o produto travado: vira a principal (a anterior vai para
     * {@code REMOVENDO}), atualiza {@code produto.imagem_principal_id}/{@code atualizado_em} e grava o evento
     * {@code FOTO}. Se uma foto enviada depois ja e a principal, esta vai direto para {@code REMOVENDO}.
     */
    Conclusao concluir(UUID imagemId, Map<String, String> miniaturas, int largura, int altura);

    enum Conclusao {
        /** Virou a foto principal. */
        PRINCIPAL,
        /** Uma foto mais nova ja e a principal; esta foi para {@code REMOVENDO}. */
        SUPERADA,
        /** A imagem nao estava mais em {@code PROCESSANDO} (removida no meio do caminho). */
        DESCARTADA
    }

    /** {@code PROCESSANDO} sem tentativas e com lease vencido → {@code RECUSADA}. */
    List<ImagemDoProduto> recusarEsgotadas(int maximoDeTentativas, String motivo);

    /** Fotos de produto excluido ha mais de {@code excluidosHa} → {@code REMOVENDO}; o produto perde a principal. */
    int removerFotosDeExcluidos(Duration excluidosHa, int limite);

    /** {@code AGUARDANDO} mais velha que {@code aguardandoMaximo} e {@code RECUSADA} vencida → {@code REMOVENDO}. */
    int expirar(Duration aguardandoMaximo, Duration recusadaMantida);

    List<ImagemDoProduto> paraRemover(int limite);

    /** Apaga a linha, so se ainda estiver em {@code REMOVENDO}. */
    void apagar(UUID imagemId);
}
