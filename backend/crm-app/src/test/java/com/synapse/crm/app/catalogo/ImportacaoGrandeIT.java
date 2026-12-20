package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.List;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Volume do desenho (secao 5.2): 50.000 linhas num .xlsx gerado com SXSSF, processadas em lotes de 500 pelo
 * metodo agendado. O tempo medido vai para o log com o marcador {@value #MARCADOR} e e registrado em
 * {@code docs/automacao/e258-medicoes-importacao.md}.
 */
class ImportacaoGrandeIT extends ApoioPlanilhasIT {

    static final String MARCADOR = "[MEDICAO_IMPORTACAO_50K]";
    private static final Logger log = LoggerFactory.getLogger(ImportacaoGrandeIT.class);
    private static final int LINHAS = 50_000;

    @Test
    @DisplayName("50 mil linhas xlsx: todas gravadas em lotes, sem estourar memoria, com tempo medido")
    void cinquentaMilLinhas() throws IOException {
        byte[] planilha = gerar();
        long inicio = System.nanoTime();
        UUID id = prepararImportacao(planilha, "cinquenta-mil.xlsx", List.of(destino(0, "nome"), destino(1, "codigo"),
                destino(2, "preco"), destino(3, "estoque"), destino(4, "descricao")), "ADICIONAR");
        long preparo = System.nanoTime();
        processar(id);

        int rodadas = 0;
        JsonNode fim = null;
        while (fim == null && rodadas++ < 40) {
            agendador.processarImportacao();
            JsonNode progresso = ler(get(gestor, IMPORTACOES + "/" + id));
            fim = "PROCESSANDO".equals(progresso.path("status").asText()) ? null : progresso;
        }
        long termino = System.nanoTime();

        assertThat(fim).as("terminou em ate 40 rodadas").isNotNull();
        assertThat(fim.path("status").asText()).isEqualTo("CONCLUIDA");
        assertThat(fim.path("total").asInt()).isEqualTo(LINHAS);
        assertThat(fim.path("criadas").asInt()).isEqualTo(LINHAS);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto", Integer.class)).isEqualTo(LINHAS);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto_evento", Integer.class)).isEqualTo(LINHAS);
        log.info("{} arquivoBytes={} envioAnalisePreviaMs={} jobMs={} totalMs={} rodadas={} linhasPorSegundo={}",
                MARCADOR, planilha.length, (preparo - inicio) / 1_000_000, (termino - preparo) / 1_000_000,
                (termino - inicio) / 1_000_000, rodadas,
                LINHAS * 1_000_000_000L / Math.max(1, termino - preparo));
    }

    private static byte[] gerar() throws IOException {
        try (SXSSFWorkbook pasta = new SXSSFWorkbook(200); ByteArrayOutputStream saida = new ByteArrayOutputStream()) {
            Sheet aba = pasta.createSheet("Produtos");
            Row cabecalho = aba.createRow(0);
            String[] titulos = {"Nome", "Código", "Preço", "Estoque", "Descrição"};
            for (int c = 0; c < titulos.length; c++) {
                cabecalho.createCell(c).setCellValue(titulos[c]);
            }
            for (int i = 1; i <= LINHAS; i++) {
                Row linha = aba.createRow(i);
                linha.createCell(0).setCellValue("Vidro temperado modelo " + i);
                linha.createCell(1).setCellValue("VT-" + i);
                linha.createCell(2).setCellValue(10 + (i % 1000) / 100.0);
                linha.createCell(3).setCellValue(i % 50);
                linha.createCell(4).setCellValue("Vidro temperado incolor de 8 mm para box, lote " + (i % 97));
            }
            pasta.write(saida);
            return saida.toByteArray();
        }
    }
}
