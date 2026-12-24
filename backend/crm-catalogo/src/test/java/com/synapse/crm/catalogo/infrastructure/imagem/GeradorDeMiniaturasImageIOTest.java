package com.synapse.crm.catalogo.infrastructure.imagem;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.zip.CRC32;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.util.unit.DataSize;

import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.foto.GeradorDeMiniaturas.Miniaturas;
import com.synapse.crm.catalogo.application.foto.ImagemRecusadaException;

class GeradorDeMiniaturasImageIOTest {

    private static final LimitesDoCatalogo.Foto LIMITES = new LimitesDoCatalogo.Foto(
            DataSize.ofMegabytes(5), List.of("image/jpeg", "image/png", "image/webp"), 40_000_000, 10_000);
    private static final Map<String, Integer> VARIANTES = Map.of("p", 96, "m", 480, "g", 1080);

    private final GravadorDeMiniaturas webp = new GravadorDeMiniaturas(0.85f);
    private final GeradorDeMiniaturasImageIO gerador = new GeradorDeMiniaturasImageIO(LIMITES, VARIANTES, webp);

    @Test
    @DisplayName("o gravador nativo carrega aqui: miniaturas em WebP")
    void gravaEmWebp() {
        assertThat(webp.formato()).isEqualTo(GravadorDeMiniaturas.Formato.WEBP);
    }

    @Test
    @DisplayName("JPEG valido: p/m/g pelo maior lado, proporcao mantida, saida WebP legivel")
    void jpegValido() throws IOException {
        Miniaturas miniaturas = gerador.gerar(codificar(listrada(2000, 1500, false), "jpg"), "image/jpeg");

        assertThat(miniaturas.largura()).isEqualTo(2000);
        assertThat(miniaturas.altura()).isEqualTo(1500);
        assertThat(miniaturas.contentType()).isEqualTo("image/webp");
        assertThat(miniaturas.extensao()).isEqualTo("webp");
        assertThat(dimensoes(miniaturas, "g")).containsExactly(1080, 810);
        assertThat(dimensoes(miniaturas, "m")).containsExactly(480, 360);
        assertThat(dimensoes(miniaturas, "p")).containsExactly(96, 72);
    }

    @Test
    @DisplayName("PNG com transparencia: sem ampliar e a transparencia continua no WebP")
    void pngValido() throws IOException {
        Miniaturas miniaturas = gerador.gerar(codificar(listrada(300, 200, true), "png"), "image/png");

        assertThat(dimensoes(miniaturas, "g")).containsExactly(300, 200);
        assertThat(dimensoes(miniaturas, "m")).containsExactly(300, 200);
        assertThat(dimensoes(miniaturas, "p")).containsExactly(96, 64);
        BufferedImage g = ler(miniaturas.variantes().get("g"));
        assertThat(g.getColorModel().hasAlpha()).isTrue();
        assertThat(new Color(g.getRGB(0, 0), true).getAlpha()).isLessThan(255);
    }

    @Test
    @DisplayName("WebP de entrada e lido em Java puro e reduzido")
    void webpValido() {
        byte[] original = webp.codificar(listrada(640, 480, false));

        Miniaturas miniaturas = gerador.gerar(original, "image/webp");

        assertThat(miniaturas.largura()).isEqualTo(640);
        assertThat(dimensoes(miniaturas, "g")).containsExactly(640, 480);
        assertThat(dimensoes(miniaturas, "p")).containsExactly(96, 72);
    }

    @Test
    @DisplayName("imagem menor que todas as variantes nao e ampliada")
    void naoAmplia() throws IOException {
        Miniaturas miniaturas = gerador.gerar(codificar(listrada(50, 40, false), "png"), "image/png");

        for (String variante : List.of("p", "m", "g")) {
            assertThat(dimensoes(miniaturas, variante)).as(variante).containsExactly(50, 40);
        }
    }

    @Test
    @DisplayName("arquivo falso declarado como imagem: recusado pelo conteudo")
    void arquivoFalso() {
        byte[] texto = "isto nao e uma foto, so tem extensao .png".getBytes(StandardCharsets.UTF_8);

        assertThatThrownBy(() -> gerador.gerar(texto, "image/png"))
                .isInstanceOfSatisfying(ImagemRecusadaException.class, e ->
                        assertThat(e.motivo()).isEqualTo(ImagemRecusadaException.CONTEUDO_INVALIDO));
    }

    @Test
    @DisplayName("PDF ou outro tipo real fora da lista: recusado")
    void tipoRealForaDaLista() {
        byte[] pdf = "%PDF-1.7\n%%EOF".getBytes(StandardCharsets.US_ASCII);

        assertThatThrownBy(() -> gerador.gerar(pdf, "image/jpeg")).isInstanceOf(ImagemRecusadaException.class);
    }

    @Test
    @DisplayName("tipo declarado diferente do detectado: recusado")
    void tipoDivergente() throws IOException {
        byte[] png = codificar(listrada(20, 20, false), "png");

        assertThatThrownBy(() -> gerador.gerar(png, "image/jpeg"))
                .isInstanceOfSatisfying(ImagemRecusadaException.class, e ->
                        assertThat(e.motivo()).isEqualTo(ImagemRecusadaException.TIPO_DIVERGENTE));
    }

    @Test
    @DisplayName("bomba de pixels: PNG pequeno que declara 20.000 x 20.000 e recusado so pelo cabecalho")
    void bombaDePixels() throws IOException {
        byte[] bomba = comDimensoes(codificar(listrada(8, 8, false), "png"), 20_000, 20_000);

        assertThat(bomba.length).isLessThan(1024);
        assertThatThrownBy(() -> gerador.gerar(bomba, "image/png"))
                .isInstanceOfSatisfying(ImagemRecusadaException.class, e ->
                        assertThat(e.motivo()).isEqualTo(ImagemRecusadaException.PIXELS_DEMAIS));
    }

    @Test
    @DisplayName("lado acima de 10.000 px e recusado mesmo com poucos pixels")
    void ladoGrandeDemais() throws IOException {
        byte[] fino = comDimensoes(codificar(listrada(8, 8, false), "png"), 10_001, 1);

        assertThatThrownBy(() -> gerador.gerar(fino, "image/png"))
                .isInstanceOfSatisfying(ImagemRecusadaException.class, e ->
                        assertThat(e.motivo()).isEqualTo(ImagemRecusadaException.PIXELS_DEMAIS));
    }

    @Test
    @DisplayName("EXIF some da saida, e a orientacao dele e aplicada antes (foto de pe continua de pe)")
    void exifRemovido() throws IOException {
        byte[] jpeg = comExif(codificar(listrada(200, 100, false), "jpg"), 6, "SEGREDO-GPS-15.79S-47.88W");
        assertThat(new String(jpeg, StandardCharsets.ISO_8859_1)).contains("Exif", "SEGREDO-GPS");

        Miniaturas miniaturas = gerador.gerar(jpeg, "image/jpeg");

        assertThat(miniaturas.largura()).isEqualTo(100);
        assertThat(miniaturas.altura()).isEqualTo(200);
        assertThat(dimensoes(miniaturas, "g")).containsExactly(100, 200);
        for (byte[] variante : miniaturas.variantes().values()) {
            String bruto = new String(variante, StandardCharsets.ISO_8859_1);
            assertThat(bruto).doesNotContain("Exif", "EXIF", "SEGREDO", "XMP ");
        }
    }

    @Test
    @DisplayName("sem o gravador nativo: JPEG q=0,85 com fundo branco no lugar da transparencia")
    void alternativaJpeg() throws IOException {
        var jpeg = new GeradorDeMiniaturasImageIO(LIMITES, VARIANTES, new GravadorDeMiniaturas(0.85f, false));

        Miniaturas miniaturas = jpeg.gerar(codificar(listrada(300, 200, true), "png"), "image/png");

        assertThat(miniaturas.contentType()).isEqualTo("image/jpeg");
        assertThat(miniaturas.extensao()).isEqualTo("jpg");
        BufferedImage g = ler(miniaturas.variantes().get("g"));
        assertThat(g.getColorModel().hasAlpha()).isFalse();
        assertThat(new Color(g.getRGB(0, 0))).isEqualTo(Color.WHITE);
    }

    @Test
    @DisplayName("o leitor nativo de WebP sai do ImageIO global: entrada continua no TwelveMonkeys")
    void leitorNativoRetirado() {
        List<String> leitores = new ArrayList<>();
        Iterator<ImageReader> it = ImageIO.getImageReadersByMIMEType("image/webp");
        it.forEachRemaining(leitor -> leitores.add(leitor.getClass().getName()));

        assertThat(leitores).isNotEmpty().noneMatch(nome -> nome.startsWith(GravadorDeMiniaturas.PACOTE_NATIVO));
        assertThat(ImageIO.getImageWritersByMIMEType("image/webp").hasNext()).isTrue();
    }

    // ---- apoio ---------------------------------------------------------------------------

    /** Listras com canto superior esquerdo transparente (quando ha alfa): conteudo que nao some na reducao. */
    static BufferedImage listrada(int largura, int altura, boolean alfa) {
        var imagem = new BufferedImage(largura, altura, alfa ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB);
        for (int x = 0; x < largura; x++) {
            for (int y = 0; y < altura; y++) {
                int cor = (x / 10 % 2 == 0) ? 0xFF2050A0 : 0xFFE0C040;
                if (alfa && x < largura / 2 && y < altura / 2) {
                    cor = 0x00000000;
                }
                imagem.setRGB(x, y, cor);
            }
        }
        return imagem;
    }

    static byte[] codificar(BufferedImage imagem, String formato) throws IOException {
        var saida = new ByteArrayOutputStream();
        assertThat(ImageIO.write(imagem, formato, saida)).isTrue();
        return saida.toByteArray();
    }

    private static BufferedImage ler(byte[] bytes) {
        try {
            BufferedImage imagem = ImageIO.read(new ByteArrayInputStream(bytes));
            assertThat(imagem).as("variante legivel").isNotNull();
            return imagem;
        } catch (IOException erro) {
            throw new AssertionError(erro);
        }
    }

    private static List<Integer> dimensoes(Miniaturas miniaturas, String variante) {
        BufferedImage imagem = ler(miniaturas.variantes().get(variante));
        return List.of(imagem.getWidth(), imagem.getHeight());
    }

    /** Reescreve largura e altura do IHDR (e o CRC): o arquivo continua pequeno e "valido". */
    private static byte[] comDimensoes(byte[] png, int largura, int altura) {
        byte[] copia = png.clone();
        ByteBuffer.wrap(copia).putInt(16, largura).putInt(20, altura);
        var crc = new CRC32();
        crc.update(copia, 12, 17);
        ByteBuffer.wrap(copia).putInt(29, (int) crc.getValue());
        return copia;
    }

    /** APP1 Exif logo depois do SOI: orientacao e um texto que nao pode sobreviver. */
    private static byte[] comExif(byte[] jpeg, int orientacao, String marcador) {
        byte[] texto = marcador.getBytes(StandardCharsets.US_ASCII);
        ByteBuffer tiff = ByteBuffer.allocate(8 + 2 + 12 + 4 + texto.length).order(java.nio.ByteOrder.LITTLE_ENDIAN);
        tiff.put((byte) 'I').put((byte) 'I').putShort((short) 42).putInt(8);
        tiff.putShort((short) 1);
        tiff.putShort((short) 0x0112).putShort((short) 3).putInt(1).putShort((short) orientacao).putShort((short) 0);
        tiff.putInt(0).put(texto);
        byte[] cabecalho = "Exif\0\0".getBytes(StandardCharsets.ISO_8859_1);
        int tamanho = 2 + cabecalho.length + tiff.capacity();
        var saida = new ByteArrayOutputStream();
        saida.write(jpeg, 0, 2);
        saida.write(0xFF);
        saida.write(0xE1);
        saida.write(tamanho >> 8);
        saida.write(tamanho & 0xFF);
        saida.writeBytes(cabecalho);
        saida.writeBytes(tiff.array());
        saida.write(jpeg, 2, jpeg.length - 2);
        return saida.toByteArray();
    }
}
