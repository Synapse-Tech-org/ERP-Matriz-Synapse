package com.synapse.crm.app.catalogo;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ADMINISTRADOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ANA;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_SUBGESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ADMINISTRADOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ATENDENTE;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_SUBGESTOR;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;
import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;

/**
 * Fundacao da E258 pelo ponto de entrada HTTP: flag desligada e 404 para qualquer papel (antes do
 * {@code @PreAuthorize}), com o Problem Details do catalogo; ligada, a aba responde se abre editavel e o
 * ATENDENTE continua fora.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@Import(ArmazenamentoDoCatalogoEmMemoria.Config.class)
class CatalogoFundacaoIT extends PostgresIT {

    private static final String ROTA = "/api/v1/automacao/produtos/permissoes";

    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapeador;
    @Autowired private ArmazenamentoDoCatalogo armazenamento;
    @Autowired private LimitesDoCatalogo limites;

    @AfterEach
    void desligar() {
        flag(false);
    }

    @Test
    @DisplayName("flag desligada: 404 CATALOGO_DESLIGADO para todo papel, inclusive quem nao teria acesso")
    void flagDesligada() throws Exception {
        flag(false);

        for (String token : List.of(token(EMAIL_ADMINISTRADOR, SENHA_ADMINISTRADOR), token(EMAIL_ANA, SENHA_ATENDENTE))) {
            ResponseEntity<String> resposta = get(token);

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
            assertThat(resposta.getHeaders().getContentType()).isEqualTo(MediaType.APPLICATION_PROBLEM_JSON);
            JsonNode corpo = mapeador.readTree(resposta.getBody());
            assertThat(corpo.path("codigo").asText()).isEqualTo("CATALOGO_CATALOGO_DESLIGADO");
            assertThat(corpo.path("type").asText())
                    .isEqualTo("https://synapse.crm/problemas/catalogo/catalogo-desligado");
        }
    }

    @Test
    @DisplayName("flag ligada: gestao recebe podeEditar; atendente recebe 403; sem token, 401")
    void flagLigada() throws Exception {
        flag(true);

        for (String token : List.of(token(EMAIL_ADMINISTRADOR, SENHA_ADMINISTRADOR), token(EMAIL_GESTOR, SENHA_GESTOR),
                token(EMAIL_SUBGESTOR, SENHA_SUBGESTOR))) {
            ResponseEntity<String> resposta = get(token);
            assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
            assertThat(mapeador.readTree(resposta.getBody()).path("podeEditar").asBoolean()).isTrue();
        }
        assertThat(get(token(EMAIL_ANA, SENHA_ATENDENTE)).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(http.getForEntity(ROTA, String.class).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("o contexto sobe com os limites do yml e aceita o storage em memoria como @Primary")
    void contexto() {
        assertThat(armazenamento).isInstanceOf(ArmazenamentoDoCatalogoEmMemoria.class);
        assertThat(limites.colunasAtivas()).isEqualTo(50);
    }

    private ResponseEntity<String> get(String token) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(token);
        return http.exchange(ROTA, HttpMethod.GET, new org.springframework.http.HttpEntity<>(cabecalhos), String.class);
    }

    private String token(String email, String senha) {
        return ApoioAutenticacao.login(http, email, senha).accessToken();
    }

    private void flag(boolean ligada) {
        jdbc.update("UPDATE feature_flag SET habilitado = ? WHERE chave = 'automacao_produtos'", ligada);
    }
}
