package com.synapse.crm.catalogo.application.foto;

import java.net.URI;
import java.time.Duration;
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
 * Passo 4 da foto (desenho, secao 3.4): o que a tela acompanha. {@code status}/{@code motivo} sao da tentativa mais
 * recente ({@code PROCESSANDO}, {@code RECUSADA} ou a principal); URLs e dimensoes sao sempre da principal, para a
 * foto atual continuar na tela enquanto uma nova processa ou depois que ela foi recusada.
 *
 * <p>Envio ainda nao confirmado ({@code AGUARDANDO}) nao aparece: a tela so consulta depois de confirmar, e um
 * envio abandonado nao pode deixa-la consultando ate expirar. Sem foto nenhuma → 404 {@code NAO_ENCONTRADO}
 * (a tela mostra "Sem foto").
 */
@Service
public class ConsultarFotoDoProdutoUseCase {

    private final ImagensDoProdutoRepositorio imagens;
    private final ArmazenamentoDoCatalogo armazenamento;
    private final LimitesDoCatalogo limites;

    public ConsultarFotoDoProdutoUseCase(
            ImagensDoProdutoRepositorio imagens, ArmazenamentoDoCatalogo armazenamento, LimitesDoCatalogo limites) {
        this.imagens = imagens;
        this.armazenamento = armazenamento;
        this.limites = limites;
    }

    /** {@code miniaturaUrl} = variante {@code p}, {@code ampliadaUrl} = {@code g}; URLs valem 5 min. */
    public record FotoDoProduto(
            UUID imagemId, StatusDaImagem status, String motivo, URI miniaturaUrl, URI ampliadaUrl, Integer largura,
            Integer altura) {}

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.ver')")
    public FotoDoProduto executar(UUID produtoId) {
        ImagemDoProduto ultima =
                imagens.ultimaTentativa(produtoId).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
        Optional<ImagemDoProduto> principal = ultima.principal() && ultima.status() == StatusDaImagem.PRONTA
                ? Optional.of(ultima)
                : imagens.principal(produtoId);
        return new FotoDoProduto(
                ultima.id(),
                ultima.status(),
                ultima.status() == StatusDaImagem.RECUSADA ? ultima.motivo() : null,
                principal.flatMap(p -> url(p, ParametrosDasImagens.MINIATURA)).orElse(null),
                principal.flatMap(p -> url(p, ParametrosDasImagens.AMPLIADA)).orElse(null),
                principal.map(ImagemDoProduto::largura).orElse(null),
                principal.map(ImagemDoProduto::altura).orElse(null));
    }

    private Optional<URI> url(ImagemDoProduto imagem, String variante) {
        Duration validade = limites.urlDeLeitura().tela();
        return imagem.miniatura(variante).map(chave -> armazenamento.urlDeLeitura(chave, validade, Optional.empty()));
    }
}
