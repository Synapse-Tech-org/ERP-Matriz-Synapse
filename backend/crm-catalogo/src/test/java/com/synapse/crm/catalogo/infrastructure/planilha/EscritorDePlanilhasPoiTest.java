package com.synapse.crm.catalogo.infrastructure.planilha;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;

import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.Test;

import com.synapse.crm.catalogo.application.planilha.EscritorDePlanilhas.Gravador;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;

class EscritorDePlanilhasPoiTest {

    private final EscritorDePlanilhasPoi escritor = new EscritorDePlanilhasPoi();

    @Test
    void csvComBomPontoEVirgulaAspasEProtecaoContraFormula() {
        ByteArrayOutputStream saida = new ByteArrayOutputStream();
        try (Gravador csv = escritor.abrir(FormatoDePlanilha.CSV, saida, List.of("Nome", "Preço"))) {
            csv.linha(Arrays.asList("=HYPERLINK(\"x\")", new BigDecimal("1234.50")));
            csv.linha(Arrays.asList("@SUM(A1)", null));
            csv.linha(Arrays.asList("-2+3", "\tcom tab"));
        }
        byte[] bytes = saida.toByteArray();

        assertThat(Arrays.copyOf(bytes, 3)).containsExactly(0xEF, 0xBB, 0xBF);
        assertThat(new String(bytes, 3, bytes.length - 3, StandardCharsets.UTF_8)).isEqualTo(
                "\"Nome\";\"Preço\"\r\n"
                        + "\"'=HYPERLINK(\"\"x\"\")\";\"1234,50\"\r\n"
                        + "\"'@SUM(A1)\";\"\"\r\n"
                        + "\"'-2+3\";\"'\tcom tab\"\r\n");
    }

    @Test
    void protecaoSoMexeNoInicio() {
        assertThat(ProtecaoContraFormula.proteger("a=b")).isEqualTo("a=b");
        assertThat(ProtecaoContraFormula.proteger("+55 11")).isEqualTo("'+55 11");
        assertThat(ProtecaoContraFormula.proteger("\rx")).isEqualTo("'\rx");
        assertThat(ProtecaoContraFormula.proteger("")).isEmpty();
    }

    @Test
    void xlsxComTextoENumeroSemFormula() throws IOException {
        ByteArrayOutputStream saida = new ByteArrayOutputStream();
        try (Gravador xlsx = escritor.abrir(FormatoDePlanilha.XLSX, saida, List.of("Nome", "Preço"))) {
            xlsx.linha(Arrays.asList("=1+1", new BigDecimal("12.9")));
        }

        try (XSSFWorkbook lido = new XSSFWorkbook(new ByteArrayInputStream(saida.toByteArray()))) {
            Row linha = lido.getSheetAt(0).getRow(1);
            assertThat(lido.getSheetAt(0).getRow(0).getCell(1).getStringCellValue()).isEqualTo("Preço");
            assertThat(linha.getCell(0).getCellType()).isEqualTo(CellType.STRING);
            assertThat(linha.getCell(0).getStringCellValue()).isEqualTo("=1+1");
            assertThat(linha.getCell(1).getNumericCellValue()).isEqualTo(12.9);
        }
    }
}
