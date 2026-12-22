package com.synapse.crm.catalogo.infrastructure.planilha;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Enumeration;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;

/**
 * Confere o pacote zip de um {@code .xlsx} antes de qualquer leitura do POI (desenho, secao 5.2): descompacta de
 * verdade cada entrada contando bytes — o tamanho declarado no zip pode mentir — e recusa zip bomb (soma acima
 * de {@code descompactado}, entrada acima de {@code entradaMaxima}, taxa de compressao acima de 100:1, entradas
 * demais). Recusa tambem pacote com macro ({@code vbaProject.bin}) ou que nao seja planilha OOXML sem macro.
 */
final class InspecaoDoPacoteXlsx {

    static final double TAXA_MINIMA = 0.01;
    static final long ENTRADA_MAXIMA = 100L * 1024 * 1024;
    static final int ENTRADAS_MAXIMAS = 1_000;
    /** Abaixo disso a taxa de compressao nao importa (XML pequeno e repetitivo comprime muito). */
    private static final long CARENCIA = 100L * 1024;
    private static final String TIPOS = "[Content_Types].xml";
    private static final String PLANILHA = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml";
    private static final int BLOCO = 64 * 1024;

    private final long descompactadoMaximo;

    InspecaoDoPacoteXlsx(long descompactadoMaximo) {
        this.descompactadoMaximo = descompactadoMaximo;
    }

    /** @throws FalhaDoCatalogo {@code TIPO_DE_ARQUIVO} ou {@code PLANILHA_INVALIDA} */
    void inspecionar(Path arquivo) {
        try (ZipFile zip = new ZipFile(arquivo.toFile())) {
            long total = 0;
            int entradas = 0;
            String tipos = null;
            for (Enumeration<? extends ZipEntry> e = zip.entries(); e.hasMoreElements();) {
                ZipEntry entrada = e.nextElement();
                if (++entradas > ENTRADAS_MAXIMAS) {
                    throw FalhasDePlanilha.suspeita();
                }
                if (entrada.getName().toLowerCase(Locale.ROOT).contains("vbaproject")) {
                    throw FalhasDePlanilha.tipo();
                }
                long bytes = medir(zip, entrada);
                total += bytes;
                if (total > descompactadoMaximo) {
                    throw FalhasDePlanilha.suspeita();
                }
                if (TIPOS.equals(entrada.getName())) {
                    tipos = ler(zip, entrada);
                }
            }
            if (tipos == null || !tipos.contains(PLANILHA)) {
                throw FalhasDePlanilha.tipo();
            }
        } catch (ZipException corrompido) {
            throw FalhasDePlanilha.ilegivel();
        } catch (IOException e) {
            throw FalhasDePlanilha.ilegivel();
        }
    }

    /** Bytes reais da entrada, parando assim que um limite estoura. */
    private long medir(ZipFile zip, ZipEntry entrada) throws IOException {
        long compactado = Math.max(entrada.getCompressedSize(), 1);
        long lidos = 0;
        try (InputStream in = zip.getInputStream(entrada)) {
            byte[] bloco = new byte[BLOCO];
            for (int n = in.read(bloco); n >= 0; n = in.read(bloco)) {
                lidos += n;
                boolean taxaSuspeita = lidos > CARENCIA && (double) compactado / lidos < TAXA_MINIMA;
                if (lidos > ENTRADA_MAXIMA || lidos > descompactadoMaximo || taxaSuspeita) {
                    throw FalhasDePlanilha.suspeita();
                }
            }
        }
        return lidos;
    }

    private static String ler(ZipFile zip, ZipEntry entrada) throws IOException {
        try (InputStream in = zip.getInputStream(entrada)) {
            return new String(in.readNBytes(1024 * 1024), StandardCharsets.UTF_8);
        }
    }
}
