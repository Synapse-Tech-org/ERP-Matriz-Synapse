package com.synapse.crm.catalogo.infrastructure.imagem;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.spi.IIORegistry;
import javax.imageio.spi.ImageReaderSpi;
import javax.imageio.stream.MemoryCacheImageOutputStream;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Codifica as miniaturas. Preferencia: <b>WebP</b> com perda pela libwebp nativa ({@code webp-imageio}); se a
 * biblioteca nativa nao carregar nesta maquina (outra arquitetura, libc diferente), cai para <b>JPEG</b> pelo
 * ImageIO, com o mesmo nivel de qualidade, e avisa no log uma vez. A troca nao muda contrato: a chave de cada
 * variante (com a extensao) fica gravada em {@code produto_imagem.miniaturas}.
 *
 * <p>O {@code webp-imageio} tambem registra um <em>leitor</em> nativo de WebP no ImageIO global. Ele e retirado
 * aqui: WebP de entrada — do catalogo, do chat e do Banco de Arquivos — continua sendo decodificado pelo
 * TwelveMonkeys, em Java puro, como antes desta dependencia existir. Conteudo nao confiavel nao chega a codigo
 * nativo; so o que nos mesmos geramos passa pela libwebp.
 */
final class GravadorDeMiniaturas {

    static final String PACOTE_NATIVO = "com.luciad.imageio.webp.";
    /** Nome do tipo de compressao do {@code webp-imageio} (a alternativa e {@code Lossless}). */
    private static final String COMPRESSAO_COM_PERDA = "Lossy";
    private static final Logger log = LoggerFactory.getLogger(GravadorDeMiniaturas.class);

    enum Formato {
        WEBP("image/webp", "webp"),
        JPEG("image/jpeg", "jpg");

        final String contentType;
        final String extensao;

        Formato(String contentType, String extensao) {
            this.contentType = contentType;
            this.extensao = extensao;
        }
    }

    private final Formato formato;
    private final float qualidade;

    GravadorDeMiniaturas(float qualidade) {
        this(qualidade, true);
    }

    /** @param preferirWebp {@code false} so em teste, para exercitar o caminho de JPEG */
    GravadorDeMiniaturas(float qualidade, boolean preferirWebp) {
        retirarLeitorNativo();
        this.qualidade = qualidade;
        this.formato = preferirWebp && webpFunciona(qualidade) ? Formato.WEBP : Formato.JPEG;
        if (preferirWebp && formato == Formato.JPEG) {
            log.warn("gravador nativo de WebP indisponivel nesta maquina; miniaturas do catalogo em JPEG");
        }
    }

    Formato formato() {
        return formato;
    }

    /** Imagem sem metadados: o que sai e so o raster, entao EXIF, ICC e XMP do original nao chegam aqui. */
    byte[] codificar(BufferedImage imagem) {
        try {
            return codificar(formato == Formato.JPEG ? semTransparencia(imagem) : imagem, formato, qualidade);
        } catch (IOException erro) {
            throw new UncheckedIOException(erro);
        }
    }

    /** Desregistra todo {@link ImageReaderSpi} do {@code webp-imageio}; idempotente. */
    static void retirarLeitorNativo() {
        IIORegistry registro = IIORegistry.getDefaultInstance();
        List<ImageReaderSpi> nativos = new ArrayList<>();
        Iterator<ImageReaderSpi> leitores = registro.getServiceProviders(ImageReaderSpi.class, false);
        while (leitores.hasNext()) {
            ImageReaderSpi leitor = leitores.next();
            if (leitor.getClass().getName().startsWith(PACOTE_NATIVO)) {
                nativos.add(leitor);
            }
        }
        nativos.forEach(spi -> registro.deregisterServiceProvider(spi, ImageReaderSpi.class));
    }

    private static boolean webpFunciona(float qualidade) {
        try {
            var amostra = new BufferedImage(2, 2, BufferedImage.TYPE_INT_ARGB);
            return codificar(amostra, Formato.WEBP, qualidade).length > 0;
        } catch (IOException | RuntimeException | LinkageError erro) {
            log.warn("teste do gravador de WebP falhou: tipoErro={}", erro.getClass().getSimpleName());
            return false;
        }
    }

    private static byte[] codificar(BufferedImage imagem, Formato formato, float qualidade) throws IOException {
        Iterator<ImageWriter> gravadores = ImageIO.getImageWritersByMIMEType(formato.contentType);
        if (!gravadores.hasNext()) {
            throw new IOException("sem gravador para " + formato);
        }
        ImageWriter gravador = gravadores.next();
        try (var saida = new ByteArrayOutputStream();
                var fluxo = new MemoryCacheImageOutputStream(saida)) {
            ImageWriteParam parametros = gravador.getDefaultWriteParam();
            parametros.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            if (formato == Formato.WEBP) {
                parametros.setCompressionType(COMPRESSAO_COM_PERDA);
            }
            parametros.setCompressionQuality(qualidade);
            gravador.setOutput(fluxo);
            gravador.write(null, new IIOImage(imagem, null, null), parametros);
            fluxo.flush();
            return saida.toByteArray();
        } finally {
            gravador.dispose();
        }
    }

    /** JPEG nao tem alfa: o fundo transparente vira branco, como a tela mostraria. */
    private static BufferedImage semTransparencia(BufferedImage imagem) {
        if (!imagem.getColorModel().hasAlpha()) {
            return imagem;
        }
        var opaca = new BufferedImage(imagem.getWidth(), imagem.getHeight(), BufferedImage.TYPE_INT_RGB);
        var desenho = opaca.createGraphics();
        try {
            desenho.drawImage(imagem, 0, 0, Color.WHITE, null);
        } finally {
            desenho.dispose();
        }
        return opaca;
    }
}
