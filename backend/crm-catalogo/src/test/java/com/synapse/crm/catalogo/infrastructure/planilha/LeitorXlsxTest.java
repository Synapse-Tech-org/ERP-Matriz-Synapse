package com.synapse.crm.catalogo.infrastructure.planilha;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.function.Predicate;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.util.unit.DataSize;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;
import com.synapse.crm.catalogo.domain.planilha.LinhaDaPlanilha;

class LeitorXlsxTest {

    @TempDir
    Path pasta;

    @Test
    void leEmStreamingEParaQuandoOConsumidorPede() throws IOException {
        Path arquivo = pasta.resolve("grande.xlsx");
        try (SXSSFWorkbook pasta = new SXSSFWorkbook(100); OutputStream out = Files.newOutputStream(arquivo)) {
            Sheet aba = pasta.createSheet("Produtos");
            for (int i = 0; i < 20_000; i++) {
                Row linha = aba.createRow(i);
                linha.createCell(0).setCellValue("Produto " + i);
                linha.createCell(1).setCellValue(i);
            }
            pasta.write(out);
        }
        List<LinhaDaPlanilha> lidas = new ArrayList<>();

        leitor(50_000, 200).percorrer(arquivo, FormatoDePlanilha.XLSX, Optional.empty(), l -> {
            lidas.add(l);
            return lidas.size() < 5;
        });

        assertThat(lidas).hasSize(5);
        assertThat(lidas.get(4).numero()).isEqualTo(5);
        assertThat(lidas.get(4).celulas()).containsExactly("Produto 4", "4");
    }

    @Test
    void formulaNuncaEAvaliadaLeOValorEmCache() throws IOException {
        Path arquivo = pasta.resolve("formula.xlsx");
        try (XSSFWorkbook pasta = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(arquivo)) {
            Row linha = pasta.createSheet("A").createRow(0);
            Cell comCache = linha.createCell(0);
            comCache.setCellFormula("1+1");
            comCache.setCellValue(99);
            linha.createCell(1).setCellFormula("HYPERLINK(\"http://169.254.169.254\",\"x\")");
            linha.createCell(2).setCellValue("texto");
            pasta.write(out);
        }

        List<LinhaDaPlanilha> lidas = todas(arquivo, Optional.empty());

        assertThat(lidas).singleElement().satisfies(l -> assertThat(l.celulas()).containsExactly("99", "", "texto"));
    }

    @Test
    void numeroFormatadoEmPortuguesECelulasVaziasNoMeioMantemPosicao() throws IOException {
        Path arquivo = pasta.resolve("numeros.xlsx");
        try (XSSFWorkbook pasta = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(arquivo)) {
            Row linha = pasta.createSheet("A").createRow(3);
            linha.createCell(0).setCellValue(1234.5);
            linha.createCell(3).setCellValue("D");
            pasta.write(out);
        }

        assertThat(todas(arquivo, Optional.empty())).singleElement().satisfies(l -> {
            assertThat(l.numero()).isEqualTo(4);
            assertThat(l.celulas()).containsExactly("1234,5", "", "", "D");
        });
    }

    @Test
    void escolheAAbaEListaAsAbas() throws IOException {
        Path arquivo = pasta.resolve("abas.xlsx");
        try (XSSFWorkbook pasta = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(arquivo)) {
            pasta.createSheet("Primeira").createRow(0).createCell(0).setCellValue("um");
            pasta.createSheet("Segunda").createRow(0).createCell(0).setCellValue("dois");
            pasta.write(out);
        }
        LeitorDePlanilhasPoi leitor = leitor(50_000, 200);

        assertThat(leitor.abas(arquivo, FormatoDePlanilha.XLSX)).containsExactly("Primeira", "Segunda");
        assertThat(todas(arquivo, Optional.of("Segunda"))).singleElement()
                .satisfies(l -> assertThat(l.celulas()).containsExactly("dois"));
        assertThatThrownBy(() -> todas(arquivo, Optional.of("Terceira"))).isInstanceOfSatisfying(FalhaDoCatalogo.class,
                f -> assertThat(f.motivo()).isEqualTo(Motivo.ENTRADA_INVALIDA));
    }

    @Test
    void recusaLinhasEColunasAlemDoLimite() throws IOException {
        Path arquivo = pasta.resolve("limites.xlsx");
        try (XSSFWorkbook pasta = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(arquivo)) {
            Sheet aba = pasta.createSheet("A");
            for (int i = 0; i < 12; i++) {
                aba.createRow(i).createCell(i % 3).setCellValue("v" + i);
            }
            pasta.write(out);
        }

        assertThatThrownBy(() -> leitor(10, 200).percorrer(arquivo, FormatoDePlanilha.XLSX, Optional.empty(), l -> true))
                .isInstanceOfSatisfying(FalhaDoCatalogo.class, f -> {
                    assertThat(f.motivo()).isEqualTo(Motivo.PLANILHA_INVALIDA);
                    assertThat(f.detalhe()).contains("A planilha passa de 10 linhas.");
                });
        assertThatThrownBy(() -> leitor(50_000, 2).percorrer(arquivo, FormatoDePlanilha.XLSX, Optional.empty(),
                l -> true)).isInstanceOfSatisfying(FalhaDoCatalogo.class,
                        f -> assertThat(f.detalhe()).contains("A planilha passa de 2 colunas."));
    }

    @Test
    void erroDoConsumidorSaiComoVeioENaoViraPlanilhaInvalida() throws IOException {
        Path arquivo = pasta.resolve("consumidor.xlsx");
        try (XSSFWorkbook pasta = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(arquivo)) {
            pasta.createSheet("A").createRow(0).createCell(0).setCellValue("x");
            pasta.write(out);
        }
        Predicate<LinhaDaPlanilha> quebra = l -> {
            throw new IllegalStateException("banco caiu");
        };

        assertThatThrownBy(() -> leitor(50_000, 200).percorrer(arquivo, FormatoDePlanilha.XLSX, Optional.empty(),
                quebra)).isExactlyInstanceOf(IllegalStateException.class).hasMessage("banco caiu");
    }

    @Test
    void identificaXlsxPeloConteudoERecusaNomeTrocado() throws IOException {
        Path arquivo = pasta.resolve("ok.xlsx");
        try (XSSFWorkbook pasta = new XSSFWorkbook(); OutputStream out = Files.newOutputStream(arquivo)) {
            pasta.createSheet("A").createRow(0).createCell(0).setCellValue("x");
            pasta.write(out);
        }
        Path texto = pasta.resolve("falso.xlsx");
        Files.writeString(texto, "nome;codigo\n");
        LeitorDePlanilhasPoi leitor = leitor(50_000, 200);

        assertThat(leitor.identificar(arquivo, "Produtos.XLSX")).isEqualTo(FormatoDePlanilha.XLSX);
        assertThatThrownBy(() -> leitor.identificar(texto, "falso.xlsx")).isInstanceOfSatisfying(FalhaDoCatalogo.class,
                f -> assertThat(f.motivo()).isEqualTo(Motivo.TIPO_DE_ARQUIVO));
        assertThatThrownBy(() -> leitor.identificar(arquivo, "planilha.xls"))
                .isInstanceOfSatisfying(FalhaDoCatalogo.class, f -> assertThat(f.motivo()).isEqualTo(Motivo.TIPO_DE_ARQUIVO));
    }

    @Test
    void recusaPacoteComMacro() throws IOException {
        Path arquivo = pasta.resolve("macro.xlsx");
        zip(arquivo, "[Content_Types].xml", TIPOS.getBytes(StandardCharsets.UTF_8), "xl/vbaProject.bin", new byte[10]);

        assertThatThrownBy(() -> new InspecaoDoPacoteXlsx(DataSize.ofMegabytes(200).toBytes()).inspecionar(arquivo))
                .isInstanceOfSatisfying(FalhaDoCatalogo.class, f -> assertThat(f.motivo()).isEqualTo(Motivo.TIPO_DE_ARQUIVO));
    }

    @Test
    void recusaZipBombPelaTaxaDeCompressao() throws IOException {
        Path arquivo = pasta.resolve("bomba.xlsx");
        zip(arquivo, "[Content_Types].xml", TIPOS.getBytes(StandardCharsets.UTF_8), "xl/worksheets/sheet1.xml",
                new byte[20 * 1024 * 1024]);

        assertThatThrownBy(() -> new InspecaoDoPacoteXlsx(DataSize.ofMegabytes(200).toBytes()).inspecionar(arquivo))
                .isInstanceOfSatisfying(FalhaDoCatalogo.class, f -> {
                    assertThat(f.motivo()).isEqualTo(Motivo.PLANILHA_INVALIDA);
                    assertThat(f.detalhe().orElseThrow()).contains("compactado de forma suspeita");
                });
    }

    @Test
    void recusaSomaDescompactadaAcimaDoLimite() throws IOException {
        Path arquivo = pasta.resolve("soma.xlsx");
        byte[] aleatorio = new byte[600 * 1024];
        new java.util.Random(7).nextBytes(aleatorio);
        zip(arquivo, "[Content_Types].xml", TIPOS.getBytes(StandardCharsets.UTF_8), "a.bin", aleatorio, "b.bin",
                aleatorio);

        assertThatThrownBy(() -> new InspecaoDoPacoteXlsx(DataSize.ofMegabytes(1).toBytes()).inspecionar(arquivo))
                .isInstanceOfSatisfying(FalhaDoCatalogo.class,
                        f -> assertThat(f.motivo()).isEqualTo(Motivo.PLANILHA_INVALIDA));
    }

    private static final String TIPOS = "<Types><Override ContentType=\"application/vnd.openxmlformats-officedocument"
            + ".spreadsheetml.sheet.main+xml\"/></Types>";

    private static void zip(Path destino, Object... nomesEConteudos) throws IOException {
        try (ZipOutputStream zip = new ZipOutputStream(Files.newOutputStream(destino))) {
            for (int i = 0; i < nomesEConteudos.length; i += 2) {
                zip.putNextEntry(new ZipEntry((String) nomesEConteudos[i]));
                zip.write((byte[]) nomesEConteudos[i + 1]);
                zip.closeEntry();
            }
        }
    }

    private List<LinhaDaPlanilha> todas(Path arquivo, Optional<String> aba) {
        List<LinhaDaPlanilha> lidas = new ArrayList<>();
        leitor(50_000, 200).percorrer(arquivo, FormatoDePlanilha.XLSX, aba, lidas::add);
        return lidas;
    }

    static LeitorDePlanilhasPoi leitor(int linhas, int colunas) {
        return new LeitorDePlanilhasPoi(limites(linhas, colunas));
    }

    static LimitesDoCatalogo limites(int linhas, int colunas) {
        return new LimitesDoCatalogo(50, new LimitesDoCatalogo.Faixa(50, 100), new LimitesDoCatalogo.Faixa(10, 20),
                new LimitesDoCatalogo.Faixa(500, 1000), 500,
                new LimitesDoCatalogo.Importacao(DataSize.ofMegabytes(20), linhas, colunas, DataSize.ofMegabytes(200),
                        500),
                new LimitesDoCatalogo.Foto(DataSize.ofMegabytes(5), List.of("image/jpeg"), 40_000_000, 10_000),
                new LimitesDoCatalogo.UrlDeLeitura(java.time.Duration.ofMinutes(5), java.time.Duration.ofHours(1),
                        java.time.Duration.ofMinutes(5)),
                java.time.Duration.ofMinutes(10));
    }
}
