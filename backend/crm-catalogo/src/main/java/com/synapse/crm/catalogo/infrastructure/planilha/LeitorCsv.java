package com.synapse.crm.catalogo.infrastructure.planilha;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.Charset;
import java.nio.charset.CharsetDecoder;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVParser;
import org.apache.commons.csv.CSVRecord;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;

/**
 * CSV com {@code commons-csv} (aspas com quebra de linha dentro da celula funcionam). Codificacao (desenho, secao
 * 5.2): BOM → UTF-8; senao UTF-8 estrito nos primeiros 64 KB; falhou → windows-1252 (o que o Excel brasileiro
 * grava). Separador: {@code ;} contra {@code ,} fora de aspas na primeira linha; empate → {@code ;}.
 * Numero da linha = numero do registro (o cabecalho e o 1), como a planilha mostra ao abrir o CSV.
 */
final class LeitorCsv {

    static final int AMOSTRA = 64 * 1024;
    static final Charset WINDOWS_1252 = Charset.forName("windows-1252");
    private static final byte[] BOM = {(byte) 0xEF, (byte) 0xBB, (byte) 0xBF};

    private LeitorCsv() {}

    /** Codificacao e separador de um CSV; {@code pularBom} quando ha BOM UTF-8 no inicio. */
    record Formato(Charset codificacao, boolean pularBom, char separador) {}

    static Formato detectar(Path arquivo) {
        byte[] inicio = inicio(arquivo);
        boolean bom = comecaComBom(inicio);
        Charset codificacao = bom || utf8Estrito(inicio) ? StandardCharsets.UTF_8 : WINDOWS_1252;
        int deslocamento = bom ? BOM.length : 0;
        String texto = new String(inicio, deslocamento, inicio.length - deslocamento, codificacao);
        return new Formato(codificacao, bom, separador(texto));
    }

    static void percorrer(Path arquivo, ColetorDeLinhas coletor) {
        Formato formato = detectar(arquivo);
        CSVFormat csv = CSVFormat.DEFAULT.builder()
                .setDelimiter(formato.separador())
                .setIgnoreEmptyLines(true)
                .get();
        try (InputStream bytes = Files.newInputStream(arquivo)) {
            if (formato.pularBom()) {
                bytes.skipNBytes(BOM.length);
            }
            try (BufferedReader texto = new BufferedReader(new InputStreamReader(bytes, formato.codificacao()));
                    CSVParser parser = CSVParser.parse(texto, csv)) {
                for (CSVRecord registro : parser) {
                    if (registro.size() > 0) {
                        coletor.exigirColuna(registro.size() - 1);
                    }
                    coletor.entregar((int) registro.getRecordNumber(), registro.toList());
                }
            }
        } catch (ColetorDeLinhas.Interrupcao interrupcao) {
            coletor.interrompido();
        } catch (FalhaDoCatalogo falha) {
            throw falha;
        } catch (IOException | UncheckedIOException | IllegalStateException e) {
            if (!coletor.interrompido()) {
                throw FalhasDePlanilha.ilegivel();
            }
        }
    }

    /** Arquivo de texto: nada de byte nulo no comeco (binario renomeado para .csv). */
    static boolean pareceTexto(Path arquivo) {
        for (byte b : inicio(arquivo)) {
            if (b == 0) {
                return false;
            }
        }
        return true;
    }

    private static byte[] inicio(Path arquivo) {
        try (InputStream in = Files.newInputStream(arquivo)) {
            return in.readNBytes(AMOSTRA);
        } catch (IOException e) {
            throw FalhasDePlanilha.ilegivel();
        }
    }

    private static boolean comecaComBom(byte[] inicio) {
        return inicio.length >= BOM.length && inicio[0] == BOM[0] && inicio[1] == BOM[1] && inicio[2] == BOM[2];
    }

    /** UTF-8 estrito; uma sequencia cortada no fim da amostra nao conta como erro. */
    static boolean utf8Estrito(byte[] amostra) {
        CharsetDecoder decodificador = StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT);
        CharBuffer saida = CharBuffer.allocate(amostra.length + 1);
        return !decodificador.decode(ByteBuffer.wrap(amostra), saida, false).isError();
    }

    /** Conta {@code ;} e {@code ,} fora de aspas ate o fim da primeira linha. */
    static char separador(String texto) {
        int pontoEVirgula = 0;
        int virgula = 0;
        boolean entreAspas = false;
        for (int i = 0; i < texto.length(); i++) {
            char c = texto.charAt(i);
            if (c == '"') {
                entreAspas = !entreAspas;
            } else if (!entreAspas && (c == '\n' || c == '\r')) {
                break;
            } else if (!entreAspas && c == ';') {
                pontoEVirgula++;
            } else if (!entreAspas && c == ',') {
                virgula++;
            }
        }
        return virgula > pontoEVirgula ? ',' : ';';
    }
}
