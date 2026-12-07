package com.synapse.crm.app.automacao;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;

/**
 * E237 (Parte A): as duas chaves da classificacao do funil que o n8n le em
 * {@code GET /internal/v1/automation-config}. O CRM so guarda e expoe.
 *
 * <p>Redis real (herdado de {@link PostgresIT}): a primeira leitura povoa o cache, entao ver o valor
 * novo logo depois do PUT prova a invalidacao por evento, nao so a escrita no banco.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@TestPropertySource(properties = "synapse.seguranca.token-interno=segredo-de-teste-e237")
class ClassificacaoDoFunilChavesIT extends PostgresIT {

    private static final String TOKEN_VALIDO = "segredo-de-teste-e237";
    private static final String HABILITADA = "funil.classificacao.habilitada";
    private static final String INATIVIDADE = "funil.classificacao.inatividade_minutos";
    private static final String MIGRATION = "db/migration/V135__classificacao_do_funil_chaves.sql";
    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    private TestRestTemplate http;

    @Autowired
    private JdbcTemplate jdbc;

    /** Pelo PUT, nao por SQL: assim a restauracao tambem invalida o cache para o proximo teste. */
    @AfterEach
    void restaurarValoresIniciais() {
        atualizarComoGestor(HABILITADA, "false");
        atualizarComoGestor(INATIVIDADE, "5");
    }

    @Test
    void migrationCriaAsDuasChavesComValoresIniciaisNoFormatoDasOutras() throws Exception {
        JsonNode habilitada = parametroNaLista(HABILITADA);
        assertThat(habilitada.path("tipo").asText()).isEqualTo("BOOLEAN");
        assertThat(habilitada.path("valor").isTextual()).isTrue();
        assertThat(habilitada.path("valor").textValue()).isEqualTo("false");

        JsonNode inatividade = parametroNaLista(INATIVIDADE);
        assertThat(inatividade.path("tipo").asText()).isEqualTo("INT");
        assertThat(inatividade.path("valor").isTextual()).isTrue();
        assertThat(inatividade.path("valor").textValue()).isEqualTo("5");
        assertThat(inatividade.path("valorMin").decimalValue()).isEqualByComparingTo("1");
        assertThat(inatividade.path("valorMax").decimalValue()).isEqualByComparingTo("1440");
        assertThat(inatividade.path("unidade").asText()).isEqualTo("minutos");

        // Mesmo formato de uma chave ja existente do contrato (V133): mesmos campos, mesma ordem.
        JsonNode referencia = parametroNaLista("ia.saudacao.habilitada");
        assertThat(nomesDosCampos(habilitada)).isEqualTo(nomesDosCampos(referencia));
        assertThat(nomesDosCampos(inatividade)).isEqualTo(nomesDosCampos(referencia));
    }

    @Test
    void rodarAMigrationDeNovoNaoMudaValorJaAlterado() throws Exception {
        atualizarComoGestor(HABILITADA, "true");
        atualizarComoGestor(INATIVIDADE, "30");

        jdbc.execute(sqlDaMigration());

        assertThat(jdbc.queryForObject(
                        "SELECT valor FROM configuracao_automacao WHERE chave = ?", String.class, HABILITADA))
                .isEqualTo("true");
        assertThat(jdbc.queryForObject(
                        "SELECT valor FROM configuracao_automacao WHERE chave = ?", String.class, INATIVIDADE))
                .isEqualTo("30");
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM configuracao_automacao WHERE chave IN (?, ?)",
                        Integer.class, HABILITADA, INATIVIDADE))
                .isEqualTo(2);
    }

    @Test
    void putAceitaOsLimitesDaFaixaERecusaForaDelaOuNaoInteiro() throws Exception {
        assertThat(putComoGestor(INATIVIDADE, "1").getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(putComoGestor(INATIVIDADE, "1440").getStatusCode()).isEqualTo(HttpStatus.OK);

        for (String invalido : new String[] {"0", "1441", "abc", "2.5"}) {
            assertThat(putComoGestor(INATIVIDADE, invalido).getStatusCode())
                    .as("valor %s", invalido)
                    .isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        }
        assertThat(putComoGestor(HABILITADA, "sim").getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);

        // Recusa nao altera o ultimo valor aceito.
        assertThat(parametroNaLista(INATIVIDADE).path("valor").textValue()).isEqualTo("1440");
    }

    @Test
    void salvarInvalidaOCacheEAutomacaoVeOValorNovoSemEsperarOTtl() throws Exception {
        // Primeira leitura povoa o cache da lista e o da chave com os valores iniciais.
        assertThat(parametroNaLista(HABILITADA).path("valor").textValue()).isEqualTo("false");
        assertThat(parametroPorChave(INATIVIDADE).path("valor").textValue()).isEqualTo("5");

        atualizarComoGestor(HABILITADA, "true");
        atualizarComoGestor(INATIVIDADE, "15");

        assertThat(parametroNaLista(HABILITADA).path("valor").textValue()).isEqualTo("true");
        assertThat(parametroNaLista(INATIVIDADE).path("valor").textValue()).isEqualTo("15");
        assertThat(parametroPorChave(INATIVIDADE).path("valor").textValue()).isEqualTo("15");
    }

    // --- apoio -----------------------------------------------------------------------------------

    private JsonNode parametroNaLista(String chave) throws Exception {
        ResponseEntity<String> resposta = comToken("/internal/v1/automation-config");
        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        for (JsonNode parametro : JSON.readTree(resposta.getBody()).path("parametros")) {
            if (chave.equals(parametro.path("chave").asText())) {
                return parametro;
            }
        }
        throw new AssertionError("chave ausente de /internal/v1/automation-config: " + chave);
    }

    private JsonNode parametroPorChave(String chave) throws Exception {
        ResponseEntity<String> resposta = comToken("/internal/v1/automation-config/" + chave);
        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        return JSON.readTree(resposta.getBody());
    }

    private static List<String> nomesDosCampos(JsonNode no) {
        List<String> nomes = new ArrayList<>();
        no.fieldNames().forEachRemaining(nomes::add);
        return nomes;
    }

    private static String sqlDaMigration() throws Exception {
        try (var entrada = new ClassPathResource(MIGRATION).getInputStream()) {
            return new String(entrada.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private void atualizarComoGestor(String chave, String valor) {
        assertThat(putComoGestor(chave, valor).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    private ResponseEntity<String> putComoGestor(String chave, String valor) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken());
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(
                "/api/v1/automacao/config/" + chave,
                HttpMethod.PUT,
                new HttpEntity<>(Map.of("valor", valor), cabecalhos),
                String.class);
    }

    private ResponseEntity<String> comToken(String url) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", TOKEN_VALIDO);
        return http.exchange(url, HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);
    }
}
