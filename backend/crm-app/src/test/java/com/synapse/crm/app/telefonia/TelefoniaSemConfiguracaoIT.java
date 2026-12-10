package com.synapse.crm.app.telefonia;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ANA;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ATENDENTE;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.time.Duration;
import java.util.UUID;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;
import com.synapse.crm.equipe.application.permissao.ResolvedorDePermissoesEfetivas;

/**
 * Sem nenhuma variavel TELEFONIA_* (o padrao de qualquer instancia hoje): o contexto sobe normalmente e, com a
 * flag ligada, as rotas respondem 503 TELEFONIA_NAO_CONFIGURADA em vez de quebrar.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
class TelefoniaSemConfiguracaoIT extends PostgresIT {

    private static final UUID RAMAL_QUALQUER = UUID.fromString("00000000-0000-4000-8000-000000000301");

    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper json;
    @Autowired private ResolvedorDePermissoesEfetivas permissoes;

    @BeforeEach
    void ligarFlag() {
        jdbc.update("UPDATE feature_flag SET habilitado = TRUE WHERE chave = 'telefonia'");
        await().atMost(Duration.ofSeconds(3)).until(() -> permissoes.flagsHabilitadas().contains("telefonia"));
    }

    @AfterEach
    void restaurar() {
        jdbc.update("DELETE FROM ramal_do_usuario");
        jdbc.update("UPDATE feature_flag SET habilitado = FALSE WHERE chave = 'telefonia'");
    }

    @Test
    @DisplayName("sem configuracao: listar, vincular e pedir credencial respondem 503 TELEFONIA_NAO_CONFIGURADA")
    void semConfiguracaoResponde503() throws Exception {
        String gestor = ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken();
        String ana = ApoioAutenticacao.login(http, EMAIL_ANA, SENHA_ATENDENTE).accessToken();
        UUID idAna = jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, EMAIL_ANA);
        jdbc.update("INSERT INTO ramal_do_usuario (usuario_id, extension_uuid, ramal) VALUES (?, ?, '301')",
                idAna, RAMAL_QUALQUER);

        assertNaoConfigurada(chamar(gestor, HttpMethod.GET, "/api/v1/telefonia/ramais-da-central", null));
        assertNaoConfigurada(chamar(gestor, HttpMethod.PUT, "/api/v1/telefonia/usuarios/" + idAna + "/ramal",
                "{\"extensionUuid\":\"" + RAMAL_QUALQUER + "\"}"));
        assertNaoConfigurada(chamar(ana, HttpMethod.GET, "/api/v1/telefonia/softphone", null));
    }

    private void assertNaoConfigurada(ResponseEntity<String> resposta) throws Exception {
        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(json.readTree(resposta.getBody()).path("motivo").asText()).isEqualTo("TELEFONIA_NAO_CONFIGURADA");
    }

    private ResponseEntity<String> chamar(String token, HttpMethod metodo, String caminho, String corpo) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.set(HttpHeaders.CONTENT_TYPE, "application/json");
        return http.exchange(caminho, metodo, new HttpEntity<>(corpo, headers), String.class);
    }
}
