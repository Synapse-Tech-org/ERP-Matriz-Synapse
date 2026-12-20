package com.synapse.crm.catalogo.infrastructure.imagem;

import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

/**
 * Leitura de cabecalhos sem decodificar a imagem. Copia minima de {@code FormatoDeArquivoBanco} (crm-core, canvas
 * do WebP) — o catalogo nao depende de crm-core — mais a orientacao EXIF do JPEG, que precisa ser aplicada antes
 * de descartar o EXIF: senao a foto tirada de pe pelo celular aparece deitada.
 */
final class CabecalhosDeImagem {

    private static final int SEM_ROTACAO = 1;
    private static final int TAG_ORIENTACAO = 0x0112;
    private static final int TIPO_SHORT = 3;

    private CabecalhosDeImagem() {}

    record Dimensoes(int largura, int altura) {}

    /**
     * WebP: confere o conteiner RIFF e devolve o canvas do VP8X, que pode ser maior que o primeiro quadro de um
     * WebP animado. Vazio quando nao ha VP8X (VP8/VP8L simples: o leitor da as dimensoes reais).
     *
     * @throws IllegalArgumentException conteiner invalido
     */
    static Optional<Dimensoes> canvasDoWebp(byte[] bytes) {
        if (bytes.length < 20 || !ascii(bytes, 0, "RIFF") || !ascii(bytes, 8, "WEBP")) {
            throw new IllegalArgumentException("conteiner WebP invalido");
        }
        ByteBuffer conteiner = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN);
        if (Integer.toUnsignedLong(conteiner.getInt(4)) + 8 != bytes.length) {
            throw new IllegalArgumentException("tamanho RIFF divergente");
        }
        String parte = new String(bytes, 12, 4, StandardCharsets.US_ASCII);
        return switch (parte) {
            case "VP8 ", "VP8L" -> Optional.empty();
            case "VP8X" -> {
                if (bytes.length < 30 || conteiner.getInt(16) != 10) {
                    throw new IllegalArgumentException("VP8X invalido");
                }
                yield Optional.of(new Dimensoes(littleEndian24(bytes, 24) + 1, littleEndian24(bytes, 27) + 1));
            }
            default -> throw new IllegalArgumentException("parte WebP desconhecida");
        };
    }

    /** Orientacao EXIF (1 a 8) do JPEG; 1 quando ausente ou ilegivel. Para antes do primeiro scan. */
    static int orientacaoDoJpeg(byte[] jpeg) {
        int i = 2;
        while (i + 4 <= jpeg.length && (jpeg[i] & 0xFF) == 0xFF) {
            int marcador = jpeg[i + 1] & 0xFF;
            if (marcador == 0xDA || marcador == 0xD9) {
                return SEM_ROTACAO;
            }
            int fim = i + 2 + bigEndian16(jpeg, i + 2);
            if (fim > jpeg.length || fim <= i + 2) {
                return SEM_ROTACAO;
            }
            if (marcador == 0xE1 && fim - i >= 10 && ascii(jpeg, i + 4, "Exif\0\0")) {
                return orientacaoDoTiff(jpeg, i + 10, fim);
            }
            i = fim;
        }
        return SEM_ROTACAO;
    }

    private static int orientacaoDoTiff(byte[] b, int base, int fim) {
        if (base + 8 > fim) {
            return SEM_ROTACAO;
        }
        ByteOrder ordem = ascii(b, base, "II") ? ByteOrder.LITTLE_ENDIAN : ByteOrder.BIG_ENDIAN;
        ByteBuffer tiff = ByteBuffer.wrap(b, 0, fim).order(ordem);
        long ifd = Integer.toUnsignedLong(tiff.getInt(base + 4));
        if (ifd > fim - base - 2L) {
            return SEM_ROTACAO;
        }
        int posicao = base + (int) ifd;
        int entradas = Short.toUnsignedInt(tiff.getShort(posicao));
        for (int k = 0; k < entradas; k++) {
            int entrada = posicao + 2 + 12 * k;
            if (entrada + 12 > fim) {
                break;
            }
            if (Short.toUnsignedInt(tiff.getShort(entrada)) == TAG_ORIENTACAO
                    && Short.toUnsignedInt(tiff.getShort(entrada + 2)) == TIPO_SHORT) {
                int valor = Short.toUnsignedInt(tiff.getShort(entrada + 8));
                return valor >= 1 && valor <= 8 ? valor : SEM_ROTACAO;
            }
        }
        return SEM_ROTACAO;
    }

    /** Desenha a imagem na orientacao certa; 5 a 8 trocam largura e altura. */
    static BufferedImage orientar(BufferedImage imagem, int orientacao) {
        if (orientacao <= SEM_ROTACAO || orientacao > 8) {
            return imagem;
        }
        int w = imagem.getWidth();
        int h = imagem.getHeight();
        AffineTransform transformacao = switch (orientacao) {
            case 2 -> new AffineTransform(-1, 0, 0, 1, w, 0);
            case 3 -> new AffineTransform(-1, 0, 0, -1, w, h);
            case 4 -> new AffineTransform(1, 0, 0, -1, 0, h);
            case 5 -> new AffineTransform(0, 1, 1, 0, 0, 0);
            case 6 -> new AffineTransform(0, 1, -1, 0, h, 0);
            case 7 -> new AffineTransform(0, -1, -1, 0, h, w);
            default -> new AffineTransform(0, -1, 1, 0, 0, w);
        };
        boolean troca = orientacao >= 5;
        BufferedImage orientada = new BufferedImage(troca ? h : w, troca ? w : h, imagem.getType());
        var desenho = orientada.createGraphics();
        try {
            desenho.drawImage(imagem, transformacao, null);
        } finally {
            desenho.dispose();
        }
        return orientada;
    }

    private static boolean ascii(byte[] bytes, int inicio, String esperado) {
        return inicio + esperado.length() <= bytes.length
                && esperado.equals(new String(bytes, inicio, esperado.length(), StandardCharsets.ISO_8859_1));
    }

    private static int bigEndian16(byte[] b, int i) {
        return ((b[i] & 0xFF) << 8) | (b[i + 1] & 0xFF);
    }

    private static int littleEndian24(byte[] b, int i) {
        return (b[i] & 0xff) | ((b[i + 1] & 0xff) << 8) | ((b[i + 2] & 0xff) << 16);
    }
}
