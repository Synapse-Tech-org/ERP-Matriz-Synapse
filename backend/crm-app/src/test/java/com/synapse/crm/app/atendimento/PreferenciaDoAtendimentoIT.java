package com.synapse.crm.app.atendimento;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ANA;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_BRUNO;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ATENDENTE;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import javax.sql.DataSource;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * E244: {@code PUT/DELETE /api/v1/atendimentos/{id}/nao-lida|fixado|silenciado} ponta a ponta. Cada marca liga,
 * desliga, e idempotente e devolve 404 para atendimento que o usuario nao alcanca. As marcas sao por usuario: o
 * negativo prova que a de um nao aparece nem e alterada pelo outro, inclusive direto no banco sob a RLS.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
class PreferenciaDoAtendimentoIT extends PostgresIT {

    private static final String PREFIXO = "E244-pref-";

    @Autowired
    private TestRestTemplate http;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private ObjectMapper json;

    @Autowired
    @Qualifier(Pools.CHAT_DATA_SOURCE) private DataSource chat;

    private UUID ana;
    private UUID bruno;
    private UUID gestor;
    private UUID atendimentoDaAna;
    private UUID atendimentoDoBruno;
    private String tokenAna;

    @BeforeEach
    void preparar() {
        ana = idDoUsuario(EMAIL_ANA);
        bruno = idDoUsuario(EMAIL_BRUNO);
        gestor = idDoUsuario(EMAIL_GESTOR);
        atendimentoDaAna = criarAtendimento(criarLead("ana", ana, "EM_ATENDIMENTO"), ana, "EM_ATENDIMENTO");
        atendimentoDoBruno = criarAtendimento(criarLead("bruno", bruno, "EM_ATENDIMENTO"), bruno, "EM_ATENDIMENTO");
        tokenAna = ApoioAutenticacao.login(http, EMAIL_ANA, SENHA_ATENDENTE).accessToken();
    }

    @AfterEach
    void limpar() {
        jdbc.update("DELETE FROM mensagem WHERE atendimento_id IN (SELECT a.id FROM atendimento a"
                + " JOIN lead l ON l.id = a.lead_id WHERE l.nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM atendimento WHERE lead_id IN (SELECT id FROM lead WHERE nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM lead WHERE nome LIKE ?", PREFIXO + "%");
    }

    @Test
    @DisplayName("nao-lida: PUT liga sem mexer na leitura, repete sem erro, DELETE desliga e avanca a leitura")
    void naoLidaLigaDesligaEIdempotente() {
        Instant lidoAntes = Instant.parse("2026-01-01T00:00:00Z");
        jdbc.update("INSERT INTO atendimento_leitura (atendimento_id, usuario_id, lido_ate) VALUES (?, ?, ?)",
                atendimentoDaAna, ana, Timestamp.from(lidoAntes));

        assertThat(chamar(tokenAna, HttpMethod.PUT, atendimentoDaAna, "nao-lida").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(chamar(tokenAna, HttpMethod.PUT, atendimentoDaAna, "nao-lida").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(marca(atendimentoDaAna, ana, "marcada_nao_lida")).isEqualTo(true);
        assertThat(lidoAte(atendimentoDaAna, ana)).isEqualTo(lidoAntes);

        assertThat(chamar(tokenAna, HttpMethod.DELETE, atendimentoDaAna, "nao-lida").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(chamar(tokenAna, HttpMethod.DELETE, atendimentoDaAna, "nao-lida").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(marca(atendimentoDaAna, ana, "marcada_nao_lida")).isEqualTo(false);
        assertThat(lidoAte(atendimentoDaAna, ana)).isAfter(lidoAntes);
    }

    @Test
    @DisplayName("POST /leitura (abrir a conversa) limpa a marca de nao lida")
    void leituraLimpaMarca() {
        chamar(tokenAna, HttpMethod.PUT, atendimentoDaAna, "nao-lida");

        ResponseEntity<String> leitura = ApoioAutenticacao.comToken(http, tokenAna, HttpMethod.POST,
                "/api/v1/atendimentos/" + atendimentoDaAna + "/leitura", String.class);

        assertThat(leitura.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(marca(atendimentoDaAna, ana, "marcada_nao_lida")).isEqualTo(false);
    }

    @Test
    @DisplayName("fixado: PUT liga e preserva o instante ao repetir, DELETE desliga e repete sem erro")
    void fixadoLigaDesligaEIdempotente() {
        assertThat(chamar(tokenAna, HttpMethod.PUT, atendimentoDaAna, "fixado").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        Object primeiro = marca(atendimentoDaAna, ana, "fixado_em");
        assertThat(primeiro).isNotNull();
        assertThat(chamar(tokenAna, HttpMethod.PUT, atendimentoDaAna, "fixado").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(marca(atendimentoDaAna, ana, "fixado_em")).isEqualTo(primeiro);

        assertThat(chamar(tokenAna, HttpMethod.DELETE, atendimentoDaAna, "fixado").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(chamar(tokenAna, HttpMethod.DELETE, atendimentoDaAna, "fixado").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(marca(atendimentoDaAna, ana, "fixado_em")).isNull();
    }

    @Test
    @DisplayName("fixado: o 4o recebe 409 com motivo e nada muda; desafixar um libera a vaga")
    void limiteDeFixados() throws Exception {
        List<UUID> fixados = List.of(
                atendimentoDaAna,
                criarAtendimento(criarLead("ana-2", ana, "EM_ATENDIMENTO"), ana, "EM_ATENDIMENTO"),
                criarAtendimento(criarLead("ana-3", ana, "EM_ATENDIMENTO"), ana, "EM_ATENDIMENTO"));
        for (UUID id : fixados) {
            assertThat(chamar(tokenAna, HttpMethod.PUT, id, "fixado").getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        }
        UUID quarto = criarAtendimento(criarLead("ana-4", ana, "EM_ATENDIMENTO"), ana, "EM_ATENDIMENTO");

        ResponseEntity<String> recusa = chamar(tokenAna, HttpMethod.PUT, quarto, "fixado");

        assertThat(recusa.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        JsonNode problema = json.readTree(recusa.getBody());
        assertThat(problema.path("motivo").asText()).isEqualTo("LIMITE_DE_FIXADOS");
        assertThat(problema.path("limite").asInt()).isEqualTo(3);
        assertThat(problema.path("detail").asText()).contains("3");
        assertThat(marca(quarto, ana, "fixado_em")).isNull();
        // Repetir um ja fixado no limite nao e o 4o: continua idempotente.
        assertThat(chamar(tokenAna, HttpMethod.PUT, atendimentoDaAna, "fixado").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);

        chamar(tokenAna, HttpMethod.DELETE, fixados.get(1), "fixado");
        assertThat(chamar(tokenAna, HttpMethod.PUT, quarto, "fixado").getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
    }

    @Test
    @DisplayName("fixado de um ciclo antigo nao ocupa vaga depois que o cliente volta com atendimento novo")
    void fixadoDeCicloAntigoNaoContaNoLimite() {
        UUID lead = criarLead("volta", ana, "EM_ATENDIMENTO");
        UUID antigo = criarAtendimento(lead, ana, "EM_ATENDIMENTO");
        chamar(tokenAna, HttpMethod.PUT, antigo, "fixado");
        chamar(tokenAna, HttpMethod.PUT, atendimentoDaAna, "fixado");
        chamar(tokenAna, HttpMethod.PUT,
                criarAtendimento(criarLead("ana-2", ana, "EM_ATENDIMENTO"), ana, "EM_ATENDIMENTO"), "fixado");
        jdbc.update("UPDATE atendimento SET status = 'FINALIZADO', finalizado_em = now(),"
                + " iniciado_em = now() - interval '1 hour' WHERE id = ?", antigo);
        criarAtendimento(lead, ana, "EM_ATENDIMENTO");

        UUID terceiro = criarAtendimento(criarLead("ana-3", ana, "EM_ATENDIMENTO"), ana, "EM_ATENDIMENTO");

        assertThat(chamar(tokenAna, HttpMethod.PUT, terceiro, "fixado").getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
    }

    @Test
    @DisplayName("silenciado: PUT liga, aparece em /silenciados, repete sem erro; DELETE desliga")
    void silenciadoLigaDesligaEIdempotente() throws Exception {
        assertThat(chamar(tokenAna, HttpMethod.PUT, atendimentoDaAna, "silenciado").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(chamar(tokenAna, HttpMethod.PUT, atendimentoDaAna, "silenciado").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(marca(atendimentoDaAna, ana, "silenciado")).isEqualTo(true);
        assertThat(silenciados(tokenAna)).contains(atendimentoDaAna.toString());

        assertThat(chamar(tokenAna, HttpMethod.DELETE, atendimentoDaAna, "silenciado").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(chamar(tokenAna, HttpMethod.DELETE, atendimentoDaAna, "silenciado").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(marca(atendimentoDaAna, ana, "silenciado")).isEqualTo(false);
        assertThat(silenciados(tokenAna)).doesNotContain(atendimentoDaAna.toString());
    }

    @Test
    @DisplayName("404 nas tres marcas, PUT e DELETE, para atendimento de colega; nada e gravado")
    void atendimentoNaoVisivelE404() {
        for (String marca : List.of("nao-lida", "fixado", "silenciado")) {
            for (HttpMethod metodo : List.of(HttpMethod.PUT, HttpMethod.DELETE)) {
                assertThat(chamar(tokenAna, metodo, atendimentoDoBruno, marca).getStatusCode())
                        .as(metodo + " " + marca).isEqualTo(HttpStatus.NOT_FOUND);
            }
        }
        assertThat(jdbc.queryForObject("SELECT count(*) FROM atendimento_preferencia_usuario WHERE atendimento_id = ?",
                Long.class, atendimentoDoBruno)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM atendimento_leitura WHERE atendimento_id = ? AND usuario_id = ?",
                Long.class, atendimentoDoBruno, ana)).isZero();
    }

    @Test
    @DisplayName("marca e do usuario: a do gestor no atendimento da Ana nao muda a linha da Ana")
    void marcaDeUmNaoAlteraAOutro() throws Exception {
        String tokenGestor = ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken();
        chamar(tokenAna, HttpMethod.PUT, atendimentoDaAna, "silenciado");

        assertThat(chamar(tokenGestor, HttpMethod.PUT, atendimentoDaAna, "nao-lida").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(chamar(tokenGestor, HttpMethod.PUT, atendimentoDaAna, "fixado").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(chamar(tokenGestor, HttpMethod.DELETE, atendimentoDaAna, "silenciado").getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);

        assertThat(marca(atendimentoDaAna, ana, "marcada_nao_lida")).isEqualTo(false);
        assertThat(marca(atendimentoDaAna, ana, "fixado_em")).isNull();
        assertThat(marca(atendimentoDaAna, ana, "silenciado")).isEqualTo(true);
        assertThat(marca(atendimentoDaAna, gestor, "marcada_nao_lida")).isEqualTo(true);
        assertThat(silenciados(tokenGestor)).doesNotContain(atendimentoDaAna.toString());
        assertThat(silenciados(tokenAna)).contains(atendimentoDaAna.toString());
    }

    @Test
    @DisplayName("RLS: sob o papel da aplicacao, o Bruno nao le nem grava a linha da Ana nem grava em atendimento alheio")
    void rlsIsolaAsLinhasPorUsuario() {
        jdbc.update("INSERT INTO atendimento_preferencia_usuario (atendimento_id, usuario_id, silenciado) VALUES (?, ?, TRUE)",
                atendimentoDaAna, ana);
        JdbcTemplate consulta = new JdbcTemplate(chat);
        new TransactionTemplate(new DataSourceTransactionManager(chat)).executeWithoutResult(tx -> {
            tx.setRollbackOnly();
            comoAplicacao(consulta, "ATENDENTE", bruno);

            assertThat(consulta.queryForObject("SELECT count(*) FROM atendimento_preferencia_usuario", Long.class))
                    .as("Bruno nao le linhas da Ana").isZero();
            assertThat(consulta.update("UPDATE atendimento_preferencia_usuario SET silenciado = FALSE"))
                    .as("Bruno nao altera linhas da Ana").isZero();
            assertThat(consulta.queryForObject("SELECT count(*) FROM atendimento WHERE id = ?", Long.class,
                    atendimentoDaAna)).as("premissa: Bruno nao alcanca o atendimento da Ana").isZero();
            assertThat(tentarGravar(consulta, atendimentoDaAna, bruno))
                    .as("Bruno nao grava marca em atendimento que nao alcanca").contains("row-level security");
        });
        new TransactionTemplate(new DataSourceTransactionManager(chat)).executeWithoutResult(tx -> {
            tx.setRollbackOnly();
            comoAplicacao(consulta, "ATENDENTE", bruno);
            assertThat(tentarGravar(consulta, atendimentoDoBruno, ana))
                    .as("Bruno nao grava linha em nome da Ana").contains("row-level security");
        });
        assertThat(marca(atendimentoDaAna, ana, "silenciado")).isEqualTo(true);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM atendimento_preferencia_usuario WHERE usuario_id = ?",
                Long.class, bruno)).isZero();
    }

    /** Mensagem do erro da tentativa, ou "gravou" se o banco aceitou (o que reprova o teste com a causa visivel). */
    private static String tentarGravar(JdbcTemplate consulta, UUID atendimentoId, UUID usuarioId) {
        consulta.execute("SAVEPOINT tentativa");
        try {
            consulta.update("INSERT INTO atendimento_preferencia_usuario (atendimento_id, usuario_id, fixado_em)"
                    + " VALUES (?, ?, now())", atendimentoId, usuarioId);
            consulta.execute("RELEASE SAVEPOINT tentativa");
            return "gravou";
        } catch (org.springframework.dao.DataAccessException recusada) {
            consulta.execute("ROLLBACK TO SAVEPOINT tentativa");
            return String.valueOf(recusada.getMostSpecificCause().getMessage());
        }
    }

    private static void comoAplicacao(JdbcTemplate consulta, String papel, UUID usuario) {
        consulta.execute("SET LOCAL ROLE synapse_app");
        consulta.execute("SELECT set_config('app.acesso_clientes', 'true', TRUE)");
        consulta.queryForList("SELECT set_config('app.papel', ?, TRUE)", papel);
        consulta.queryForList("SELECT set_config('app.usuario_id', ?, TRUE)", usuario.toString());
    }

    private ResponseEntity<String> chamar(String token, HttpMethod metodo, UUID atendimentoId, String marca) {
        return ApoioAutenticacao.comToken(http, token, metodo,
                "/api/v1/atendimentos/" + atendimentoId + "/" + marca, String.class);
    }

    private String silenciados(String token) {
        return ApoioAutenticacao.comToken(http, token, HttpMethod.GET, "/api/v1/atendimentos/silenciados", String.class)
                .getBody();
    }

    private Object marca(UUID atendimentoId, UUID usuarioId, String coluna) {
        List<Map<String, Object>> linhas = jdbc.queryForList(
                "SELECT " + coluna + " AS valor FROM atendimento_preferencia_usuario WHERE atendimento_id = ? AND usuario_id = ?",
                atendimentoId, usuarioId);
        if (linhas.isEmpty()) return coluna.equals("fixado_em") ? null : false;
        return linhas.getFirst().get("valor");
    }

    private Instant lidoAte(UUID atendimentoId, UUID usuarioId) {
        Timestamp valor = jdbc.queryForObject(
                "SELECT lido_ate FROM atendimento_leitura WHERE atendimento_id = ? AND usuario_id = ?",
                Timestamp.class, atendimentoId, usuarioId);
        return valor == null ? null : valor.toInstant();
    }

    private UUID idDoUsuario(String email) {
        return jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, email);
    }

    private UUID criarLead(String nome, UUID dono, String status) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO lead (id, nome, atendente_responsavel_id, status_basico)"
                + " VALUES (?, ?, ?, ?::status_basico_lead)", id, PREFIXO + nome + "-" + id, dono, status);
        return id;
    }

    private UUID criarAtendimento(UUID leadId, UUID atendenteId, String status) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO atendimento (id, lead_id, atendente_id, status, iniciado_em)"
                + " VALUES (?, ?, ?, ?::status_atendimento, now())", id, leadId, atendenteId, status);
        return id;
    }
}
