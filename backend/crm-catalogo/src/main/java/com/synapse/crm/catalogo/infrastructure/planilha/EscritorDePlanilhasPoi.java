package com.synapse.crm.catalogo.infrastructure.planilha;

import java.io.FilterOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.List;

import org.apache.commons.csv.CSVFormat;
import org.apache.commons.csv.CSVPrinter;
import org.apache.commons.csv.QuoteMode;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.planilha.EscritorDePlanilhas;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;

/**
 * Escrita em streaming (desenho, secao 3.5). CSV: UTF-8 com BOM (o Excel brasileiro reconhece os acentos),
 * {@code ;}, CRLF, toda celula entre aspas, numero com virgula decimal e {@link ProtecaoContraFormula} em todo
 * texto. XLSX: {@code SXSSFWorkbook} com janela de {@value #JANELA} linhas; celula de texto nunca vira formula.
 */
@Component
class EscritorDePlanilhasPoi implements EscritorDePlanilhas {

    static final int JANELA = 200;
    /** Limite de caracteres de uma celula do Excel. */
    static final int MAXIMO_CELULA_XLSX = 32_767;
    private static final byte[] BOM = {(byte) 0xEF, (byte) 0xBB, (byte) 0xBF};

    @Override
    public Gravador abrir(FormatoDePlanilha formato, OutputStream destino, List<String> cabecalho) {
        Gravador gravador = formato == FormatoDePlanilha.XLSX ? new Xlsx(destino) : new Csv(destino);
        gravador.linha(cabecalho);
        return gravador;
    }

    /** Numero como o Excel pt-BR le num CSV: sem agrupamento, virgula decimal. */
    static String numeroPtBr(Number numero) {
        return new BigDecimal(numero.toString()).toPlainString().replace('.', ',');
    }

    private static final class Csv implements Gravador {

        private final CSVPrinter impressora;

        Csv(OutputStream destino) {
            try {
                OutputStream semFechar = new SemFechar(destino);
                semFechar.write(BOM);
                CSVFormat formato = CSVFormat.DEFAULT.builder().setDelimiter(';').setRecordSeparator("\r\n")
                        .setQuoteMode(QuoteMode.ALL).get();
                this.impressora = new CSVPrinter(new OutputStreamWriter(semFechar, StandardCharsets.UTF_8), formato);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }

        @Override
        public void linha(List<?> celulas) {
            try {
                impressora.printRecord(celulas.stream().map(Csv::texto).toList());
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }

        private static String texto(Object celula) {
            if (celula == null) {
                return "";
            }
            return celula instanceof Number numero ? numeroPtBr(numero) : ProtecaoContraFormula.proteger(celula.toString());
        }

        @Override
        public void close() {
            try {
                impressora.close(true);
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }
    }

    private static final class Xlsx implements Gravador {

        private final OutputStream destino;
        private final SXSSFWorkbook pasta = new SXSSFWorkbook(JANELA);
        private final Sheet aba = pasta.createSheet("Produtos");
        private int proximaLinha;

        Xlsx(OutputStream destino) {
            this.destino = destino;
        }

        @Override
        public void linha(List<?> celulas) {
            Row linha = aba.createRow(proximaLinha++);
            for (int i = 0; i < celulas.size(); i++) {
                Object valor = celulas.get(i);
                if (valor == null) {
                    continue;
                }
                Cell celula = linha.createCell(i);
                if (valor instanceof Number numero) {
                    celula.setCellValue(numero.doubleValue());
                } else {
                    String texto = valor.toString();
                    celula.setCellValue(texto.length() <= MAXIMO_CELULA_XLSX ? texto
                            : texto.substring(0, MAXIMO_CELULA_XLSX));
                }
            }
        }

        @Override
        public void close() {
            try (SXSSFWorkbook p = pasta) {
                p.write(new SemFechar(destino));
            } catch (IOException e) {
                throw new UncheckedIOException(e);
            }
        }
    }

    /** O gravador termina o arquivo; quem abriu o destino o fecha. */
    private static final class SemFechar extends FilterOutputStream {

        SemFechar(OutputStream destino) {
            super(destino);
        }

        @Override
        public void write(byte[] b, int inicio, int tamanho) throws IOException {
            out.write(b, inicio, tamanho);
        }

        @Override
        public void close() throws IOException {
            flush();
        }
    }
}
