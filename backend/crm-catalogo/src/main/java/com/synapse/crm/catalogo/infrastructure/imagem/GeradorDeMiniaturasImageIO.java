package com.synapse.crm.catalogo.infrastructure.imagem;

import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.MemoryCacheImageInputStream;

import org.apache.tika.Tika;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.foto.GeradorDeMiniaturas;
import com.synapse.crm.catalogo.application.foto.ImagemRecusadaException;
import com.synapse.crm.catalogo.application.foto.ParametrosDasImagens;

/**
 * Miniaturas p/m/g das fotos (desenho, secao 3.4), em ordem de custo crescente:
 *
 * <ol>
 *   <li>tipo real pelo conteudo (Tika): so JPEG, PNG e WebP, e igual ao declarado;
 *   <li>so cabecalho ({@link ImageReader} sem decodificar; canvas do VP8X no WebP): mais de 40 Mpx ou lado acima
 *       de 10.000 px recusa antes de alocar o raster — bytes nao limitam pixels;
 *   <li>decodificacao com subsampling: o raster nunca passa muito do tamanho da maior variante;
 *   <li>orientacao EXIF aplicada; variantes reduzidas da maior para a menor, sem ampliar;
 *   <li>codificacao sem metadados ({@link GravadorDeMiniaturas}).
 * </ol>
 *
 * <p>Erro do decodificador sobre conteudo que passou pelas etapas 1 e 2 e recusa: o arquivo esta quebrado e tentar
 * de novo daria o mesmo resultado. Erro ao codificar e nosso, nao da imagem: sobe como erro transitorio.
 */
@Component
class GeradorDeMiniaturasImageIO implements GeradorDeMiniaturas {

    private static final List<String> TIPOS = List.of("image/jpeg", "image/png", "image/webp");
    private static final String JPEG = "image/jpeg";
    private static final String WEBP = "image/webp";
    private static final int SEM_ROTACAO = 1;
    private static final int PRIMEIRA_ORIENTACAO_DEITADA = 5;

    private final Tika tika = new Tika();
    private final LimitesDoCatalogo.Foto limites;
    /** Da maior para a menor: cada variante sai da anterior. */
    private final List<Map.Entry<String, Integer>> variantes;
    private final GravadorDeMiniaturas gravador;

    @Autowired
    GeradorDeMiniaturasImageIO(LimitesDoCatalogo limites, ParametrosDasImagens parametros) {
        this(limites.foto(), parametros.variantes(), new GravadorDeMiniaturas(parametros.qualidade()));
    }

    GeradorDeMiniaturasImageIO(
            LimitesDoCatalogo.Foto limites, Map<String, Integer> variantes, GravadorDeMiniaturas gravador) {
        this.limites = limites;
        this.variantes = variantes.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
                .toList();
        this.gravador = gravador;
    }

    private record Decodificada(BufferedImage raster, int largura, int altura) {}

    @Override
    public Miniaturas gerar(byte[] original, String tipoDeclarado) {
        String tipo = verificarTipo(original, tipoDeclarado);
        Decodificada decodificada = decodificar(original, tipo);
        int orientacao = JPEG.equals(tipo) ? CabecalhosDeImagem.orientacaoDoJpeg(original) : SEM_ROTACAO;
        BufferedImage imagem = CabecalhosDeImagem.orientar(decodificada.raster(), orientacao);
        boolean deitada = orientacao >= PRIMEIRA_ORIENTACAO_DEITADA;
        int largura = deitada ? decodificada.altura() : decodificada.largura();
        int altura = deitada ? decodificada.largura() : decodificada.altura();
        GravadorDeMiniaturas.Formato formato = gravador.formato();
        return new Miniaturas(largura, altura, formato.contentType, formato.extensao,
                codificarVariantes(imagem, Math.max(largura, altura)));
    }

    private String verificarTipo(byte[] original, String tipoDeclarado) {
        String tipo = tika.detect(original);
        if (!TIPOS.contains(tipo) || !limites.tipos().contains(tipo)) {
            throw new ImagemRecusadaException(ImagemRecusadaException.CONTEUDO_INVALIDO);
        }
        if (!tipo.equals(tipoDeclarado)) {
            throw new ImagemRecusadaException(ImagemRecusadaException.TIPO_DIVERGENTE);
        }
        return tipo;
    }

    private Decodificada decodificar(byte[] original, String tipo) {
        try (ImageInputStream entrada = new MemoryCacheImageInputStream(new ByteArrayInputStream(original))) {
            ImageReader leitor = leitorJavaPuro(tipo)
                    .orElseThrow(() -> new ImagemRecusadaException(ImagemRecusadaException.CONTEUDO_INVALIDO));
            try {
                leitor.setInput(entrada, true, true);
                int largura = leitor.getWidth(0);
                int altura = leitor.getHeight(0);
                exigirDentroDosLimites(largura, altura);
                if (WEBP.equals(tipo)) {
                    CabecalhosDeImagem.canvasDoWebp(original)
                            .ifPresent(canvas -> exigirDentroDosLimites(canvas.largura(), canvas.altura()));
                }
                ImageReadParam leitura = leitor.getDefaultReadParam();
                int amostragem = Math.max(1, Math.max(largura, altura) / maiorVariante());
                leitura.setSourceSubsampling(amostragem, amostragem, 0, 0);
                return new Decodificada(normalizar(leitor.read(0, leitura)), largura, altura);
            } finally {
                leitor.dispose();
            }
        } catch (ImagemRecusadaException recusa) {
            throw recusa;
        } catch (IOException | RuntimeException quebrada) {
            throw new ImagemRecusadaException(ImagemRecusadaException.CONTEUDO_INVALIDO);
        }
    }

    private void exigirDentroDosLimites(int largura, int altura) {
        if (largura < 1 || altura < 1) {
            throw new ImagemRecusadaException(ImagemRecusadaException.CONTEUDO_INVALIDO);
        }
        if ((long) largura * altura > limites.pixels() || Math.max(largura, altura) > limites.lado()) {
            throw new ImagemRecusadaException(ImagemRecusadaException.PIXELS_DEMAIS);
        }
    }

    /** O leitor nativo do {@code webp-imageio} ja foi retirado do registro; o filtro e a segunda trava. */
    private static Optional<ImageReader> leitorJavaPuro(String tipo) {
        Iterator<ImageReader> leitores = ImageIO.getImageReadersByMIMEType(tipo);
        while (leitores.hasNext()) {
            ImageReader leitor = leitores.next();
            if (!leitor.getClass().getName().startsWith(GravadorDeMiniaturas.PACOTE_NATIVO)) {
                return Optional.of(leitor);
            }
            leitor.dispose();
        }
        return Optional.empty();
    }

    private int maiorVariante() {
        return variantes.get(0).getValue();
    }

    private Map<String, byte[]> codificarVariantes(BufferedImage imagem, int ladoOriginal) {
        Map<String, byte[]> codificadas = new LinkedHashMap<>();
        BufferedImage atual = imagem;
        for (Map.Entry<String, Integer> variante : variantes) {
            atual = reduzir(atual, Math.min(variante.getValue(), ladoOriginal));
            codificadas.put(variante.getKey(), gravador.codificar(atual));
        }
        return codificadas;
    }

    /** Reducao em metades e um passo final bilinear: um passo so serrilha quando a reducao e grande. */
    static BufferedImage reduzir(BufferedImage imagem, int lado) {
        if (Math.max(imagem.getWidth(), imagem.getHeight()) <= lado) {
            return imagem;
        }
        BufferedImage atual = imagem;
        while (Math.max(atual.getWidth(), atual.getHeight()) / 2 >= lado) {
            atual = redimensionar(atual, Math.max(1, atual.getWidth() / 2), Math.max(1, atual.getHeight() / 2));
        }
        double escala = (double) lado / Math.max(atual.getWidth(), atual.getHeight());
        return redimensionar(atual, Math.max(1, (int) Math.round(atual.getWidth() * escala)),
                Math.max(1, (int) Math.round(atual.getHeight() * escala)));
    }

    private static BufferedImage redimensionar(BufferedImage imagem, int largura, int altura) {
        if (imagem.getWidth() == largura && imagem.getHeight() == altura) {
            return imagem;
        }
        var reduzida = new BufferedImage(largura, altura, imagem.getType());
        Graphics2D desenho = reduzida.createGraphics();
        try {
            desenho.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            desenho.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            desenho.drawImage(imagem, 0, 0, largura, altura, null);
        } finally {
            desenho.dispose();
        }
        return reduzida;
    }

    /** RGB ou ARGB inteiro: paleta, cinza e 16 bits viram um tipo que todo passo seguinte aceita. */
    private static BufferedImage normalizar(BufferedImage imagem) {
        int tipo = imagem.getColorModel().hasAlpha() ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB;
        if (imagem.getType() == tipo) {
            return imagem;
        }
        var normalizada = new BufferedImage(imagem.getWidth(), imagem.getHeight(), tipo);
        Graphics2D desenho = normalizada.createGraphics();
        try {
            desenho.drawImage(imagem, 0, 0, null);
        } finally {
            desenho.dispose();
        }
        return normalizada;
    }
}
