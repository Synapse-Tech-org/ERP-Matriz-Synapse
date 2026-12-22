package com.synapse.crm.catalogo.application.foto;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FlagDoCatalogo;

/**
 * Limpeza das fotos (desenho, secoes 2 e 3.4), uma rodada limitada por vez:
 *
 * <ol>
 *   <li>{@code PROCESSANDO} sem tentativas → {@code RECUSADA};
 *   <li>fotos de produto excluido ha mais de 30 dias → {@code REMOVENDO};
 *   <li>{@code AGUARDANDO} nunca confirmada (&gt; 1 h) e {@code RECUSADA} ja vista (&gt; 1 h) → {@code REMOVENDO};
 *   <li>{@code REMOVENDO}: remove todos os objetos possiveis da imagem e apaga a linha.
 * </ol>
 *
 * <p>A transicao para {@code REMOVENDO} acontece antes de tocar no storage: uma confirmacao que chegue no mesmo
 * instante encontra {@code REMOVENDO} e responde 404, em vez de processar um original ja apagado. Storage fora →
 * a rodada para e a proxima retoma; nada e apagado do banco sem o objeto ter saido.
 */
@Service
public class LimparImagensDoCatalogoUseCase {

    static final String TENTATIVAS_ESGOTADAS = "Não foi possível processar a foto. Envie de novo.";
    private static final Logger log = LoggerFactory.getLogger(LimparImagensDoCatalogoUseCase.class);

    private final FlagDoCatalogo flag;
    private final ImagensDoProdutoRepositorio imagens;
    private final ArmazenamentoDoCatalogo armazenamento;
    private final ParametrosDasImagens parametros;

    public LimparImagensDoCatalogoUseCase(
            FlagDoCatalogo flag,
            ImagensDoProdutoRepositorio imagens,
            ArmazenamentoDoCatalogo armazenamento,
            ParametrosDasImagens parametros) {
        this.flag = flag;
        this.imagens = imagens;
        this.armazenamento = armazenamento;
        this.parametros = parametros;
    }

    /** @return linhas apagadas nesta rodada */
    @PreAuthorize(AcessoAoCatalogo.SERVICO)
    public int executar() {
        if (!flag.ligada()) {
            return 0;
        }
        imagens.recusarEsgotadas(parametros.tentativas(), TENTATIVAS_ESGOTADAS);
        imagens.removerFotosDeExcluidos(parametros.excluidosHa(), parametros.limpezaLote());
        imagens.expirar(parametros.aguardandoMaximo(), parametros.recusadaMantida());
        return apagarRemovidas();
    }

    private int apagarRemovidas() {
        int apagadas = 0;
        for (ImagemDoProduto imagem : imagens.paraRemover(parametros.limpezaLote())) {
            try {
                ChavesDaImagem.todas(imagem.produtoId(), imagem.id(), parametros.variantes().keySet())
                        .forEach(armazenamento::remover);
                imagem.miniaturas().values().forEach(armazenamento::remover);
            } catch (FalhaDoCatalogo falha) {
                log.warn("limpeza de fotos do catalogo interrompida: motivo={}", falha.motivo());
                break;
            }
            imagens.apagar(imagem.id());
            apagadas++;
        }
        return apagadas;
    }
}
