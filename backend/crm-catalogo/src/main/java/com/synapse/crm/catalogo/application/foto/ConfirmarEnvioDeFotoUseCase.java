package com.synapse.crm.catalogo.application.foto;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.domain.StatusDaImagem;

/**
 * Passo 3 da foto (desenho, secao 3.4): o navegador avisa que o POST ao storage terminou. Confere que o objeto
 * existe e cabe no limite e passa a imagem para {@code PROCESSANDO}; o job faz o resto. Idempotente: confirmar de
 * novo uma imagem ja em processamento ou pronta responde o mesmo.
 */
@Service
public class ConfirmarEnvioDeFotoUseCase {

    static final String AINDA_NAO_CHEGOU = "A foto ainda não chegou ao armazenamento. Envie de novo.";

    private final ImagensDoProdutoRepositorio imagens;
    private final ArmazenamentoDoCatalogo armazenamento;
    private final LimitesDoCatalogo limites;

    public ConfirmarEnvioDeFotoUseCase(
            ImagensDoProdutoRepositorio imagens, ArmazenamentoDoCatalogo armazenamento, LimitesDoCatalogo limites) {
        this.imagens = imagens;
        this.armazenamento = armazenamento;
        this.limites = limites;
    }

    public record EnvioConfirmado(UUID imagemId, StatusDaImagem status) {}

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.produtos')")
    public EnvioConfirmado executar(UUID produtoId, UUID imagemId) {
        ImagemDoProduto imagem =
                imagens.buscar(produtoId, imagemId).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
        return switch (imagem.status()) {
            case PROCESSANDO, PRONTA -> new EnvioConfirmado(imagemId, imagem.status());
            case RECUSADA, REMOVENDO -> throw new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO);
            case AGUARDANDO -> confirmar(imagem);
        };
    }

    private EnvioConfirmado confirmar(ImagemDoProduto imagem) {
        Optional<Long> tamanho = armazenamento.tamanho(imagem.objeto());
        if (tamanho.isEmpty()) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, AINDA_NAO_CHEGOU, Map.of());
        }
        if (tamanho.get() > limites.foto().tamanhoMaximo().toBytes()) {
            // A politica ja limita o tamanho; isto so pega storage que ignorou a condicao.
            imagens.recusar(imagem.id(), ImagemRecusadaException.GRANDE_DEMAIS);
            armazenamento.remover(imagem.objeto());
            throw new FalhaDoCatalogo(Motivo.ARQUIVO_GRANDE_DEMAIS);
        }
        if (imagens.marcarProcessando(imagem.id(), tamanho.get())) {
            return new EnvioConfirmado(imagem.id(), StatusDaImagem.PROCESSANDO);
        }
        // Outra confirmacao chegou antes: responde o que ela deixou.
        return executar(imagem.produtoId(), imagem.id());
    }
}
