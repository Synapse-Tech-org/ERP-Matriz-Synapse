package com.synapse.crm.app.equipe;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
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
import org.springframework.test.context.TestPropertySource;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.equipe.application.permissao.ResolvedorDePermissoesEfetivas;

/**
 * E250: {@code GET /internal/v1/atendentes/disponiveis?incluirIndisponiveis=true}. Primeiro os disponiveis, na
 * ordem do rodizio; depois, por nome, quem so nao esta online. Quem esta desligado para a IA, inativo, de ferias ou
 * em setor que nao recebe da triagem nunca aparece. So os usuarios deste cenario (prefixo no nome) sao conferidos:
 * o seed e os outros ITs dividem o mesmo banco.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@TestPropertySource(properties = "synapse.seguranca.token-interno=e250-lista-token")
class ListaDeAtendentesComIndisponiveisIT extends PostgresIT {

    private static final String TOKEN = "e250-lista-token";
    private static final String PREFIXO = "E250L-";

    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper json;
    @Autowired private ResolvedorDePermissoesEfetivas flags;

    private UUID gestor;

    @BeforeEach
    void preparar() {
        gestor = jdbc.queryForObject("SELECT id FROM usuario WHERE papel = 'GESTOR' LIMIT 1", UUID.class);
        jdbc.update("UPDATE configuracao_automacao SET valor = 'false' WHERE chave = 'ia.distribuicao.sequencial'");
        desligarSetores();
    }

    @AfterEach
    void limpar() {
        jdbc.update("DELETE FROM ferias_usuario WHERE usuario_id IN (SELECT id FROM usuario WHERE nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM usuario_setor WHERE setor_id IN (SELECT id FROM setor WHERE nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM setor WHERE nome LIKE ?", PREFIXO + "%");
        jdbc.update("DELETE FROM disponibilidade_atendente_ia WHERE atendente_id IN (SELECT id FROM usuario WHERE nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM usuario WHERE nome LIKE ?", PREFIXO + "%");
        desligarSetores();
    }

    @Test
    @DisplayName("sem o parametro: so os disponiveis, todos com disponivel=true, e os campos de sempre mais disponivel")
    void semOParametroNaoMudaNada() throws Exception {
        UUID online = atendente("A-online", "ONLINE", true, true);
        atendente("B-offline", "OFFLINE", true, true);

        JsonNode lista = json.readTree(chamar("").getBody());

        List<JsonNode> nossos = nossos(lista);
        assertThat(nossos).hasSize(1);
        assertThat(nossos.get(0).path("usuarioId").asText()).isEqualTo(online.toString());
        assertThat(nossos.get(0).path("disponivel").asBoolean()).isTrue();
        assertThat(nossos.get(0).fieldNames()).toIterable().containsExactly("usuarioId", "nome", "email", "disponivel");
        for (JsonNode item : lista) {
            assertThat(item.path("disponivel").asBoolean()).isTrue();
        }
        assertThat(chamar("?incluirIndisponiveis=false").getBody()).isEqualTo(chamar("").getBody());
    }

    @Test
    @DisplayName("com o parametro: disponiveis primeiro, depois os indisponiveis por nome; desligados, inativos e de ferias ficam fora")
    void incluiOsIndisponiveisPorNome() throws Exception {
        UUID zeca = atendente("Z-online", "ONLINE", true, true);
        UUID ausente = atendente("D-ausente", "AUSENTE", true, true);
        UUID offline = atendente("B-offline", "OFFLINE", true, true);
        UUID pausado = atendente("C-pausa", "ONLINE", true, true);
        jdbc.update("UPDATE usuario SET presenca_gestao = 'PAUSA', presenca_gestao_ate = now() + interval '1 hour' WHERE id = ?", pausado);
        UUID desligado = atendente("E-desligado-da-ia", "OFFLINE", false, true);
        UUID inativo = atendente("F-inativo", "OFFLINE", true, false);
        UUID deFerias = atendente("G-ferias", "OFFLINE", true, true);
        jdbc.update("INSERT INTO ferias_usuario (usuario_id, inicio, fim, criado_por)"
                + " VALUES (?, now() - interval '1 hour', now() + interval '1 day', ?)", deFerias, gestor);

        ResponseEntity<String> resposta = chamar("?incluirIndisponiveis=true");

        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        List<JsonNode> nossos = nossos(json.readTree(resposta.getBody()));
        assertThat(nossos.stream().map(item -> item.path("usuarioId").asText()).toList())
                .containsExactly(zeca.toString(), offline.toString(), pausado.toString(), ausente.toString());
        assertThat(nossos.stream().map(item -> item.path("disponivel").asBoolean()).toList())
                .containsExactly(true, false, false, false);
        assertThat(resposta.getBody()).doesNotContain(desligado.toString(), inativo.toString(), deFerias.toString());
    }

    @Test
    @DisplayName("com setores ligados, quem esta em setor que nao recebe da triagem nao aparece nem como indisponivel")
    void setorQueNaoRecebeNaoApareceComoIndisponivel() throws Exception {
        UUID recebe = atendente("A-setor-recebe", "OFFLINE", true, true);
        UUID naoRecebe = atendente("B-setor-nao-recebe", "OFFLINE", true, true);
        UUID setorQueRecebe = setor("recebe", true);
        UUID setorQueNaoRecebe = setor("nao-recebe", false);
        jdbc.update("INSERT INTO usuario_setor (usuario_id, setor_id) VALUES (?, ?)", recebe, setorQueRecebe);
        jdbc.update("INSERT INTO usuario_setor (usuario_id, setor_id) VALUES (?, ?)", naoRecebe, setorQueNaoRecebe);

        assertThat(ids(nossos(json.readTree(chamar("?incluirIndisponiveis=true").getBody()))))
                .as("setores desligados: o setor nao filtra ninguem")
                .containsExactly(recebe.toString(), naoRecebe.toString());

        ligarSetores();

        assertThat(ids(nossos(json.readTree(chamar("?incluirIndisponiveis=true").getBody()))))
                .containsExactly(recebe.toString());
    }

    @Test
    @DisplayName("sem token a rota continua recusada")
    void semTokenRecusa() {
        ResponseEntity<String> resposta = http.exchange(
                "/internal/v1/atendentes/disponiveis?incluirIndisponiveis=true",
                HttpMethod.GET, new HttpEntity<>(new HttpHeaders()), String.class);

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    private List<JsonNode> nossos(JsonNode lista) {
        List<JsonNode> nossos = new ArrayList<>();
        for (JsonNode item : lista) {
            if (item.path("nome").asText().startsWith(PREFIXO)) {
                nossos.add(item);
            }
        }
        return nossos;
    }

    private static List<String> ids(List<JsonNode> itens) {
        return itens.stream().map(item -> item.path("usuarioId").asText()).toList();
    }

    private ResponseEntity<String> chamar(String consulta) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-Synapse-Token", TOKEN);
        return http.exchange("/internal/v1/atendentes/disponiveis" + consulta, HttpMethod.GET,
                new HttpEntity<>(headers), String.class);
    }

    private UUID atendente(String marcador, String presenca, boolean disponivelParaIa, boolean ativo) {
        UUID id = UUID.randomUUID();
        String senha = jdbc.queryForObject("SELECT senha_hash FROM usuario WHERE papel = 'GESTOR' LIMIT 1", String.class);
        jdbc.update("INSERT INTO usuario (id,nome,email,senha_hash,papel,status_presenca,ativo)"
                        + " VALUES (?,?,?,?,'ATENDENTE',CAST(? AS status_presenca),?)",
                id, PREFIXO + marcador, id + "@e250.invalid", senha, presenca, ativo);
        jdbc.update("INSERT INTO disponibilidade_atendente_ia (atendente_id,disponivel_para_ia) VALUES (?,?)",
                id, disponivelParaIa);
        return id;
    }

    private UUID setor(String marcador, boolean recebeDaTriagem) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO setor (id, nome, recebe_da_triagem) VALUES (?, ?, ?)", id, PREFIXO + marcador, recebeDaTriagem);
        return id;
    }

    private void ligarSetores() {
        jdbc.update("UPDATE feature_flag SET habilitado = TRUE WHERE chave = 'setores'");
        CachesDeConfiguracao.aguardarSetores(flags, true);
    }

    private void desligarSetores() {
        jdbc.update("UPDATE feature_flag SET habilitado = FALSE WHERE chave = 'setores'");
        CachesDeConfiguracao.aguardarSetores(flags, false);
    }
}
