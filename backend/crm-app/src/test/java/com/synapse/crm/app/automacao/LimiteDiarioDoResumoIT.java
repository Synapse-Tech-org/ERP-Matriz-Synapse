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
 * E250: limite diario de resumo e preenchimento automatico. O CRM so guarda e publica o valor; quem conta as
 * execucoes e a automacao, que procura exatamente esta chave em {@code GET /internal/v1/automation-config}.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@TestPropertySource(properties = "synapse.seguranca.token-interno=segredo-de-teste-e250")
class LimiteDiarioDoResumoIT extends PostgresIT {

    private static final String TOKEN_VALIDO = "segredo-de-teste-e250";
    private static final String CHAVE = "resumo.limite_diario";
    private static final String SEM_LIMITE = "0";
    private static final String MIGRATION = "db/migration/V144__limite_diario_do_resumo.sql";
    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    private TestRestTemplate http;

    @Autowired
    private JdbcTemplate jdbc;

    /** Pelo PUT, nao por SQL: assim a restauracao tambem invalida o cache para o proximo teste. */
    @AfterEach
    void restaurarValorInicial() {
        assertThat(putComoGestor(SEM_LIMITE).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    void baseLimpaPublicaAChaveSemLimiteNoFormatoDasOutras() throws Exception {
        JsonNode limite = parametroNaLista(CHAVE);

        assertThat(limite.path("valor").isTextual()).isTrue();
        assertThat(limite.path("valor").textValue()).isEqualTo(SEM_LIMITE);
        assertThat(limite.path("tipo").asText()).isEqualTo("INT");
        assertThat(limite.path("unidade").asText()).isEqualTo("execucoes");
        assertThat(limite.path("valorMin").decimalValue()).isEqualByComparingTo("0");
        assertThat(limite.path("valorMax").decimalValue()).isEqualByComparingTo("100000");
        assertThat(limite.path("descricao").asText()).contains("0 = sem limite");
        assertThat(nomesDosCampos(limite)).isEqualTo(nomesDosCampos(parametroNaLista("ia.resumo.intervalo_horas")));
    }

    @Test
    void migrationNaoSobrescreveChaveJaConfigurada() throws Exception {
        assertThat(putComoGestor("300").getStatusCode()).isEqualTo(HttpStatus.OK);

        jdbc.execute(sqlDaMigration());

        assertThat(jdbc.queryForList("SELECT valor FROM configuracao_automacao WHERE chave = ?", String.class, CHAVE))
                .containsExactly("300");
    }

    @Test
    void putRespeitaAFaixaEAutomacaoVeOValorNovoSemEsperarOCache() throws Exception {
        assertThat(parametroNaLista(CHAVE).path("valor").textValue()).isEqualTo(SEM_LIMITE);

        assertThat(putComoGestor("100000").getStatusCode()).isEqualTo(HttpStatus.OK);
        for (String invalido : List.of("-1", "100001", "abc", "1.5")) {
            assertThat(putComoGestor(invalido).getStatusCode())
                    .as("valor %s", invalido)
                    .isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        }

        assertThat(parametroNaLista(CHAVE).path("valor").textValue()).isEqualTo("100000");
    }

    // --- apoio -----------------------------------------------------------------------------------

    /** A automacao recusa a configuracao quando a chave vem repetida, por isso a lista tem de trazer uma so. */
    private JsonNode parametroNaLista(String chave) throws Exception {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", TOKEN_VALIDO);
        ResponseEntity<String> resposta = http.exchange(
                "/internal/v1/automation-config", HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);
        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);

        List<JsonNode> encontrados = new ArrayList<>();
        for (JsonNode parametro : JSON.readTree(resposta.getBody()).path("parametros")) {
            if (chave.equals(parametro.path("chave").asText())) {
                encontrados.add(parametro);
            }
        }
        assertThat(encontrados).as("ocorrencias de %s", chave).hasSize(1);
        return encontrados.getFirst();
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

    private ResponseEntity<String> putComoGestor(String valor) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken());
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(
                "/api/v1/automacao/config/" + CHAVE,
                HttpMethod.PUT,
                new HttpEntity<>(Map.of("valor", valor), cabecalhos),
                String.class);
    }
}
