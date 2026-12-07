package com.synapse.crm.app.core;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ANA;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ATENDENTE;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.dao.DataIntegrityViolationException;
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
 * E237 (Parte B): "Quando usar esta etapa". O gestor grava pelo PUT de etapa que ja existia; a
 * Automacao le em {@code GET /internal/v1/etapas}, que so muda por acrescimo.
 *
 * <p>Usa a etapa do seed de dev ({@code R__seed_dev.sql}) e reenvia nome, ordem e cor dela:
 * {@code ordem} e unica na tabela, e uma etapa propria disputaria posicao com outros testes.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@TestPropertySource(properties = "synapse.seguranca.token-interno=segredo-de-teste-e237-etapa")
class DescricaoDaEtapaIT extends PostgresIT {

    private static final String TOKEN_VALIDO = "segredo-de-teste-e237-etapa";
    private static final UUID ETAPA = UUID.fromString("e1000000-0000-4000-8000-000000000001");
    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    private TestRestTemplate http;

    @Autowired
    private JdbcTemplate jdbc;

    @AfterEach
    void limparDescricao() {
        jdbc.update("UPDATE etapa_atendimento SET descricao = NULL WHERE id = ?", ETAPA);
    }

    @Test
    void etapasExistentesNascemSemDescricaoEOInternalDevolveNullExplicito() throws Exception {
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM etapa_atendimento WHERE descricao IS NOT NULL", Integer.class))
                .isZero();

        for (JsonNode etapa : etapasInternas()) {
            assertThat(etapa.has("descricao")).as("campo presente mesmo sem valor").isTrue();
            assertThat(etapa.get("descricao").isNull()).isTrue();
        }
    }

    @Test
    void gestorSalvaELeADescricaoSemEspacosNasPontas() throws Exception {
        ResponseEntity<String> resposta = putComoGestor("  Cliente enviou medidas e pediu orçamento.\n ");

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        String esperada = "Cliente enviou medidas e pediu orçamento.";
        assertThat(JSON.readTree(resposta.getBody()).path("descricao").asText()).isEqualTo(esperada);
        assertThat(descricaoNoBanco()).isEqualTo(esperada);
        assertThat(etapaInterna().path("descricao").asText()).isEqualTo(esperada);
        assertThat(etapaPublica().path("descricao").asText()).isEqualTo(esperada);
    }

    @Test
    void milCaracteresPassamEMilEUmSaoRecusadosComProblemDetails() throws Exception {
        String mil = "a".repeat(1000);
        assertThat(putComoGestor(mil).getStatusCode()).isEqualTo(HttpStatus.OK);
        // Os espacos das pontas saem antes de contar.
        assertThat(putComoGestor("  " + mil + "  ").getStatusCode()).isEqualTo(HttpStatus.OK);

        ResponseEntity<String> recusada = putComoGestor("b".repeat(1001));

        assertThat(recusada.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(recusada.getHeaders().getContentType()).hasToString("application/problem+json");
        assertThat(JSON.readTree(recusada.getBody()).path("detail").asText()).contains("1000");
        assertThat(descricaoNoBanco()).isEqualTo(mil);
    }

    @Test
    void vazioOuSoEspacosViraNullEAusentePreserva() throws Exception {
        assertThat(putComoGestor("Primeiro contato.").getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(putComoGestor(null).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(descricaoNoBanco()).as("ausente preserva").isEqualTo("Primeiro contato.");

        assertThat(putComoGestor("   ").getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(descricaoNoBanco()).as("so espacos limpa").isNull();
        assertThat(etapaInterna().get("descricao").isNull()).isTrue();

        assertThat(putComoGestor("Outra.").getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(putComoGestor("").getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(descricaoNoBanco()).as("vazio limpa").isNull();
    }

    @Test
    void camposAntigosDoInternalNaoMudamENovoEntraNoFim() throws Exception {
        assertThat(putComoGestor("Qualquer.").getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode etapa = etapaInterna();

        List<String> campos = new ArrayList<>();
        etapa.fieldNames().forEachRemaining(campos::add);
        assertThat(campos).containsExactly("id", "nome", "ordem", "corVisual", "resultado", "descricao");

        Map<String, Object> banco = jdbc.queryForMap(
                "SELECT nome, ordem, cor_visual, resultado::text AS resultado FROM etapa_atendimento WHERE id = ?",
                ETAPA);
        assertThat(etapa.path("id").asText()).isEqualTo(ETAPA.toString());
        assertThat(etapa.path("nome").asText()).isEqualTo(banco.get("nome"));
        assertThat(etapa.path("ordem").isNumber()).isTrue();
        assertThat(etapa.path("ordem").asInt()).isEqualTo(((Number) banco.get("ordem")).intValue());
        assertThat(etapa.path("resultado").asText()).isEqualTo(banco.get("resultado"));
    }

    @Test
    void atendenteNaoEditaADescricao() {
        assertThat(put(EMAIL_ANA, SENHA_ATENDENTE, "Tentativa.").getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(descricaoNoBanco()).isNull();
    }

    @Test
    void bancoRecusaUpdateDiretoForaDaRegra() {
        assertThatThrownBy(() -> jdbc.update(
                        "UPDATE etapa_atendimento SET descricao = ? WHERE id = ?", "c".repeat(1001), ETAPA))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update(
                        "UPDATE etapa_atendimento SET descricao = '   ' WHERE id = ?", ETAPA))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    // --- apoio -----------------------------------------------------------------------------------

    private String descricaoNoBanco() {
        return jdbc.queryForObject("SELECT descricao FROM etapa_atendimento WHERE id = ?", String.class, ETAPA);
    }

    private ResponseEntity<String> putComoGestor(String descricao) {
        return put(EMAIL_GESTOR, SENHA_GESTOR, descricao);
    }

    private ResponseEntity<String> put(String email, String senha, String descricao) {
        Map<String, Object> atual = jdbc.queryForMap(
                "SELECT nome, ordem, cor_visual FROM etapa_atendimento WHERE id = ?", ETAPA);
        Map<String, Object> corpo = new HashMap<>();
        corpo.put("nome", atual.get("nome"));
        corpo.put("ordem", atual.get("ordem"));
        corpo.put("corVisual", atual.get("cor_visual"));
        if (descricao != null) {
            corpo.put("descricao", descricao);
        }
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(ApoioAutenticacao.login(http, email, senha).accessToken());
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange("/api/v1/etapas/" + ETAPA, HttpMethod.PUT, new HttpEntity<>(corpo, cabecalhos), String.class);
    }

    private JsonNode etapasInternas() throws Exception {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", TOKEN_VALIDO);
        ResponseEntity<String> resposta = http.exchange(
                "/internal/v1/etapas", HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);
        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        return JSON.readTree(resposta.getBody());
    }

    private JsonNode etapaInterna() throws Exception {
        return porId(etapasInternas());
    }

    private JsonNode etapaPublica() throws Exception {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken());
        ResponseEntity<String> resposta = http.exchange(
                "/api/v1/etapas", HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);
        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        return porId(JSON.readTree(resposta.getBody()));
    }

    private static JsonNode porId(JsonNode lista) {
        for (JsonNode etapa : lista) {
            if (ETAPA.toString().equals(etapa.path("id").asText())) {
                return etapa;
            }
        }
        throw new AssertionError("etapa do seed ausente: " + ETAPA);
    }
}
