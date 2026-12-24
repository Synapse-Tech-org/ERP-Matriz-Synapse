package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.synapse.crm.app.seguranca.ApoioAutenticacao;

/** Exportacao pelas rotas (desenho, secao 3.5), com o job chamado como o agendador chamaria. */
class ExportacaoDeProdutosIT extends ApoioPlanilhasIT {

    @BeforeEach
    void produtos() {
        produto("Vidro temperado 8mm", "VT-8", Map.of("preco", 189.9, "estoque", 3), true);
        produto("=HYPERLINK(\"http://x\")", "F-1", Map.of("descricao", "+perigo"), true);
        produto("Box antigo", "BX-0", Map.of("preco", 50), false);
    }

    @Test
    @DisplayName("csv: BOM, ponto e virgula, so ativos, protecao contra formula e url assinada de download")
    void csv() {
        UUID id = solicitar(Map.of("formato", "CSV", "filtro", Map.of("ativo", true)));

        JsonNode situacao = concluir(id);

        assertThat(situacao.path("total").asInt()).isEqualTo(2);
        assertThat(situacao.path("processadas").asInt()).isEqualTo(2);
        assertThat(situacao.path("url").asText()).contains(ArmazenamentoDoCatalogoEmMemoria.HOST,
                "download=produtos.csv");
        assertThat(situacao.has("erro")).isFalse();
        String texto = new String(conteudo(id), StandardCharsets.UTF_8);
        assertThat(texto).startsWith("\uFEFF\"Nome\";\"Código\";\"Preço\";\"Descrição\";\"Estoque\";\"Ativo\"\r\n");
        assertThat(texto).contains("\"'=HYPERLINK(\"\"http://x\"\")\";\"F-1\";\"\";\"'+perigo\";\"\";\"Sim\"");
        assertThat(texto).contains("\"Vidro temperado 8mm\";\"VT-8\";\"189,90\";\"\";\"3\";\"Sim\"");
        assertThat(texto).doesNotContain("Box antigo");
    }

    @Test
    @DisplayName("xlsx com busca: so o que casa com q, numero como numero")
    void xlsxComBusca() throws IOException {
        UUID id = solicitar(Map.of("formato", "XLSX", "filtro", Map.of("q", "vidro")));

        concluir(id);

        try (XSSFWorkbook pasta = new XSSFWorkbook(new ByteArrayInputStream(conteudo(id)))) {
            Sheet aba = pasta.getSheetAt(0);
            assertThat(aba.getLastRowNum()).isEqualTo(1);
            assertThat(aba.getRow(1).getCell(0).getStringCellValue()).isEqualTo("Vidro temperado 8mm");
            assertThat(aba.getRow(1).getCell(2).getNumericCellValue()).isEqualTo(189.9);
        }
    }

    @Test
    @DisplayName("arquivo expira em 24 h: o job esquece o objeto e o GET nao traz mais url")
    void expiracao() {
        UUID id = solicitar(Map.of("formato", "CSV"));
        concluir(id);
        String objeto = jdbc.queryForObject("SELECT objeto FROM produto_exportacao WHERE id = ?", String.class, id);
        jdbc.update("UPDATE produto_exportacao SET concluida_em = now() - interval '25 hours' WHERE id = ?", id);

        agendador.processarExportacao();

        JsonNode situacao = ler(get(gestor, EXPORTACOES + "/" + id));
        assertThat(situacao.path("status").asText()).isEqualTo("CONCLUIDA");
        assertThat(situacao.has("url")).isFalse();
        assertThat(armazenamento.chaves()).doesNotContain(objeto);
    }

    @Test
    @DisplayName("filtro por coluna que nao pode ser filtrada: 400 FILTRO_INVALIDO; formato invalido: 400")
    void filtroInvalido() {
        ResponseEntity<String> coluna = post(gestor, EXPORTACOES,
                Map.of("formato", "CSV", "filtro", Map.of("f", Map.of("preco", "10"))));
        assertThat(coluna.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(ler(coluna).path("codigo").asText()).isEqualTo("CATALOGO_FILTRO_INVALIDO");
        assertThat(post(gestor, EXPORTACOES, Map.of("formato", "PDF")).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    @DisplayName("flag desligada: 404; atendente: 403")
    void flagEPermissao() {
        String atendente = token(ApoioAutenticacao.EMAIL_ANA, ApoioAutenticacao.SENHA_ATENDENTE);
        assertThat(post(atendente, EXPORTACOES, Map.of("formato", "CSV")).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);

        flag(false);
        assertThat(post(gestor, EXPORTACOES, Map.of("formato", "CSV")).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    private UUID solicitar(Map<String, Object> pedido) {
        ResponseEntity<String> resposta = post(gestor, EXPORTACOES, pedido);
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.ACCEPTED);
        JsonNode corpo = ler(resposta);
        assertThat(corpo.path("status").asText()).isEqualTo("PENDENTE");
        return UUID.fromString(corpo.path("id").asText());
    }

    private JsonNode concluir(UUID id) {
        agendador.processarExportacao();
        JsonNode situacao = ler(get(gestor, EXPORTACOES + "/" + id));
        assertThat(situacao.path("status").asText()).as(situacao.toString()).isEqualTo("CONCLUIDA");
        return situacao;
    }

    private byte[] conteudo(UUID id) {
        String objeto = jdbc.queryForObject("SELECT objeto FROM produto_exportacao WHERE id = ?", String.class, id);
        return armazenamento.conteudo(objeto).orElseThrow().bytes();
    }
}
