package com.synapse.crm.catalogo.application.foto;

import java.net.URI;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.PoliticaDeEnvio;

/**
 * Passo 1 da foto (desenho, secao 3.4): confere tipo e tamanho declarados, assina a politica de POST direto ao
 * storage e registra a imagem {@code AGUARDANDO}. A politica fixa a chave, o {@code Content-Type} declarado e o
 * tamanho maximo — o storage recusa o que fugir dela, e o job confere o conteudo de novo depois.
 *
 * <p>Assina antes de gravar: a transacao nao segura conexao durante a chamada ao storage, e uma politica que nao
 * chegou a ser usada nao deixa lixo (a linha {@code AGUARDANDO} sem envio expira na limpeza).
 */
@Service
public class PedirEnvioDeFotoUseCase {

    private final ImagensDoProdutoRepositorio imagens;
    private final ArmazenamentoDoCatalogo armazenamento;
    private final LimitesDoCatalogo limites;

    public PedirEnvioDeFotoUseCase(
            ImagensDoProdutoRepositorio imagens, ArmazenamentoDoCatalogo armazenamento, LimitesDoCatalogo limites) {
        this.imagens = imagens;
        this.armazenamento = armazenamento;
        this.limites = limites;
    }

    public record EnvioDeFoto(
            UUID imagemId, URI url, Map<String, String> campos, long tamanhoMaximo, List<String> tipos,
            Instant expiraEm) {}

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.produtos')")
    public EnvioDeFoto executar(UUID produtoId, String tipo, Long bytes) {
        long tamanhoMaximo = limites.foto().tamanhoMaximo().toBytes();
        validar(tipo, bytes, tamanhoMaximo);
        if (!imagens.produtoDisponivel(produtoId)) {
            throw new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO);
        }
        UUID imagemId = UUID.randomUUID();
        String objeto = ChavesDaImagem.original(produtoId, imagemId);
        PoliticaDeEnvio politica =
                armazenamento.politicaDeEnvio(objeto, tipo, tamanhoMaximo, limites.politicaDeEnvio());
        imagens.criarAguardando(imagemId, produtoId, objeto, tipo, bytes);
        return new EnvioDeFoto(imagemId, politica.url(), politica.campos(), tamanhoMaximo, limites.foto().tipos(),
                politica.expiraEm());
    }

    private void validar(String tipo, Long bytes, long tamanhoMaximo) {
        if (tipo == null || bytes == null || bytes < 1) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        if (!limites.foto().tipos().contains(tipo)) {
            throw new FalhaDoCatalogo(Motivo.TIPO_DE_ARQUIVO, "Envie uma foto JPG, PNG ou WebP.", Map.of());
        }
        if (bytes > tamanhoMaximo) {
            throw new FalhaDoCatalogo(Motivo.ARQUIVO_GRANDE_DEMAIS,
                    "A foto passa de " + limites.foto().tamanhoMaximo().toMegabytes() + " MB.", Map.of());
        }
    }
}
