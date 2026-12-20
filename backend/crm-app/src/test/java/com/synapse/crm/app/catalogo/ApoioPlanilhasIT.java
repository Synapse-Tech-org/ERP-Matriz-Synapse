package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.streaming.SXSSFWorkbook;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;
import com.synapse.crm.catalogo.application.importacao.ProdutosDaImportacao;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TextoDeBusca;
import com.synapse.crm.catalogo.domain.TipoDeColuna;

/**
 * Base dos ITs da frente C (importacao e exportacao): um contexto so para todas as suites (o spy de
 * {@link ProdutosDaImportacao} fica aqui para nao criar um segundo contexto). O agendador nao roda sozinho nos
 * ITs ({@code synapse.agendamento.habilitado=false}): cada teste chama o metodo agendado, como o timer faria.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@Import(ArmazenamentoDoCatalogoEmMemoria.Config.class)
abstract class ApoioPlanilhasIT extends PostgresIT {

    static final String IMPORTACOES = "/api/v1/automacao/produtos/importacoes";
    static final String EXPORTACOES = "/api/v1/automacao/produtos/exportacoes";

    @Autowired TestRestTemplate http;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper mapeador;
    @Autowired ArmazenamentoDoCatalogoEmMemoria armazenamento;
    @Autowired AgendadorDePlanilhasDoCatalogo agendador;
    @MockitoSpyBean ProdutosDaImportacao produtosDaImportacao;

    String gestor;

    @BeforeEach
    void prepararCatalogo() {
        limpar();
        armazenamento.limpar();
        flag(true);
        gestor = token(ApoioAutenticacao.EMAIL_GESTOR, ApoioAutenticacao.SENHA_GESTOR);
    }

    @AfterEach
    void desligarCatalogo() {
        Mockito.reset(produtosDaImportacao);
        flag(false);
        limpar();
    }

    void limpar() {
        jdbc.update("DELETE FROM produto_evento");
        jdbc.update("DELETE FROM produto");
        jdbc.update("DELETE FROM produto_importacao");
        jdbc.update("DELETE FROM produto_exportacao");
        jdbc.update("DELETE FROM produto_coluna WHERE chave NOT IN ('nome', 'codigo', 'preco', 'descricao', 'estoque')");
    }

    void flag(boolean ligada) {
        jdbc.update("UPDATE feature_flag SET habilitado = ? WHERE chave = 'automacao_produtos'", ligada);
    }

    String token(String email, String senha) {
        return ApoioAutenticacao.login(http, email, senha).accessToken();
    }

    // ---- HTTP ----

    ResponseEntity<String> enviar(String token, byte[] conteudo, String nome) {
        MultiValueMap<String, Object> corpo = new LinkedMultiValueMap<>();
        corpo.add("arquivo", new ByteArrayResource(conteudo) {
            @Override
            public String getFilename() {
                return nome;
            }
        });
        HttpHeaders cabecalhos = cabecalhos(token);
        cabecalhos.setContentType(MediaType.MULTIPART_FORM_DATA);
        return http.exchange(IMPORTACOES, HttpMethod.POST, new HttpEntity<>(corpo, cabecalhos), String.class);
    }

    ResponseEntity<String> post(String token, String rota, Object corpo) {
        HttpHeaders cabecalhos = cabecalhos(token);
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(rota, HttpMethod.POST, new HttpEntity<>(json(corpo), cabecalhos), String.class);
    }

    ResponseEntity<String> get(String token, String rota) {
        return http.exchange(rota, HttpMethod.GET, new HttpEntity<>(cabecalhos(token)), String.class);
    }

    ResponseEntity<byte[]> baixar(String token, String rota) {
        return http.exchange(rota, HttpMethod.GET, new HttpEntity<>(cabecalhos(token)), byte[].class);
    }

    JsonNode ler(ResponseEntity<String> resposta) {
        try {
            return mapeador.readTree(resposta.getBody());
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private String json(Object corpo) {
        try {
            return mapeador.writeValueAsString(corpo);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    private static HttpHeaders cabecalhos(String token) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(token);
        return cabecalhos;
    }

    // ---- fluxo ----

    /** Envia, analisa e confere a previa; devolve o id pronto para processar. */
    UUID prepararImportacao(byte[] conteudo, String nome, List<Map<String, Object>> mapeamento, String modo) {
        ResponseEntity<String> enviada = enviar(gestor, conteudo, nome);
        assertThat(enviada.getStatusCode().value()).as(enviada.getBody()).isEqualTo(201);
        UUID id = UUID.fromString(ler(enviada).path("id").asText());
        ResponseEntity<String> analise = post(gestor, IMPORTACOES + "/" + id + "/analise", Map.of());
        assertThat(analise.getStatusCode().value()).as(analise.getBody()).isEqualTo(200);
        ResponseEntity<String> previa = post(gestor, IMPORTACOES + "/" + id + "/previa",
                Map.of("mapeamento", mapeamento, "modo", modo));
        assertThat(previa.getStatusCode().value()).as(previa.getBody()).isEqualTo(200);
        return id;
    }

    void processar(UUID id) {
        ResponseEntity<String> resposta = post(gestor, IMPORTACOES + "/" + id + "/processar", Map.of());
        assertThat(resposta.getStatusCode().value()).as(resposta.getBody()).isEqualTo(202);
    }

    /** Chama o metodo agendado ate a importacao sair de PROCESSANDO (ou estourar as rodadas). */
    JsonNode rodarAteTerminar(UUID id, int rodadasMaximas) {
        for (int i = 0; i < rodadasMaximas; i++) {
            agendador.processarImportacao();
            JsonNode progresso = ler(get(gestor, IMPORTACOES + "/" + id));
            if (!"PROCESSANDO".equals(progresso.path("status").asText())) {
                return progresso;
            }
        }
        throw new AssertionError("importacao nao terminou em " + rodadasMaximas + " rodadas");
    }

    static Map<String, Object> destino(int indice, String coluna) {
        return Map.of("indice", indice, "coluna", coluna);
    }

    // ---- dados ----

    static byte[] xlsx(List<List<Object>> linhas) {
        try (SXSSFWorkbook pasta = new SXSSFWorkbook(200); ByteArrayOutputStream saida = new ByteArrayOutputStream()) {
            Sheet aba = pasta.createSheet("Produtos");
            for (int i = 0; i < linhas.size(); i++) {
                Row linha = aba.createRow(i);
                List<Object> celulas = linhas.get(i);
                for (int c = 0; c < celulas.size(); c++) {
                    Object valor = celulas.get(c);
                    if (valor instanceof Number numero) {
                        linha.createCell(c).setCellValue(numero.doubleValue());
                    } else if (valor != null) {
                        linha.createCell(c).setCellValue(valor.toString());
                    }
                }
            }
            pasta.write(saida);
            return saida.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** Produto gravado direto no banco (como a tela da frente A gravaria). */
    UUID produto(String nome, String codigo, Map<String, Object> valores, boolean ativo) {
        UUID id = UUID.randomUUID();
        List<ColunaDoProduto> colunas = List.of(
                new ColunaDoProduto(UUID.randomUUID(), "descricao", "Descrição", TipoDeColuna.TEXTO_LONGO, List.of(), 40,
                        false, true, true, null, true, false, ColunaDoProduto.Origem.MANUAL, 0));
        jdbc.update("INSERT INTO produto (id, nome, nome_ordem, codigo, valores, busca, ativo, origem)"
                + " VALUES (?, ?, ?, ?, CAST(? AS jsonb), ?, ?, 'MANUAL')", id, nome, TextoDeBusca.normalizar(nome),
                codigo, json(valores), TextoDeBusca.montar(nome, codigo, valores, colunas), ativo);
        return id;
    }

    static BigDecimal decimal(JsonNode no) {
        return no.decimalValue();
    }
}
