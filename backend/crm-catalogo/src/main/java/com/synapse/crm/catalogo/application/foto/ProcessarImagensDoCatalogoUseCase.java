package com.synapse.crm.catalogo.application.foto;

import java.time.Duration;
import java.util.List;
import java.util.concurrent.Executor;
import java.util.concurrent.RejectedExecutionException;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FlagDoCatalogo;
import com.synapse.crm.sharedkernel.identidade.ContextoDeServico;

/**
 * Rodada do job de fotos (desenho, secao 3.4): reivindica ate {@code lote} imagens {@code PROCESSANDO} (lease +
 * {@code SKIP LOCKED}, seguro entre replicas) e entrega cada uma ao {@code catalogoImagensExecutor}. O scheduler
 * so reivindica e despacha: decodificar e reduzir imagem e CPU pesada e roda no executor proprio (Bulkhead).
 * Executor cheio → a reivindicacao volta sem gastar tentativa e a proxima rodada pega.
 *
 * <p>Flag desligada: nao faz nada.
 */
@Service
public class ProcessarImagensDoCatalogoUseCase {

    public static final String EXECUTOR = "catalogoImagensExecutor";
    static final String SERVICO = "catalogo-imagens";

    private final FlagDoCatalogo flag;
    private final ImagensDoProdutoRepositorio imagens;
    private final ProcessarImagemDoProduto processador;
    private final Executor executor;
    private final ParametrosDasImagens parametros;

    public ProcessarImagensDoCatalogoUseCase(
            FlagDoCatalogo flag,
            ImagensDoProdutoRepositorio imagens,
            ProcessarImagemDoProduto processador,
            @Qualifier(EXECUTOR) Executor executor,
            ParametrosDasImagens parametros) {
        this.flag = flag;
        this.imagens = imagens;
        this.processador = processador;
        this.executor = executor;
        this.parametros = parametros;
    }

    /** @return quantas imagens foram entregues ao executor */
    @PreAuthorize(AcessoAoCatalogo.SERVICO)
    public int executar() {
        if (!flag.ligada()) {
            return 0;
        }
        List<ImagemDoProduto> reivindicadas =
                imagens.reivindicar(parametros.lote(), parametros.lease(), parametros.tentativas());
        int entregues = 0;
        for (ImagemDoProduto imagem : reivindicadas) {
            try {
                executor.execute(() -> ContextoDeServico.executarComo(SERVICO, () -> processador.processar(imagem)));
                entregues++;
            } catch (RejectedExecutionException cheio) {
                imagens.adiar(imagem.id(), Duration.ZERO, true);
            }
        }
        return entregues;
    }
}
