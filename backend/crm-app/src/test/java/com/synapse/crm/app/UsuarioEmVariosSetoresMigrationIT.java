package com.synapse.crm.app;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

/**
 * E255: a V148 relaxa "um usuario, um setor" com um {@code DROP INDEX}. Prova, num banco na V147 com dados
 * (usuarios com zero e com um setor): nada e perdido nem reescrito, o indice some, o segundo setor passa a ser aceito,
 * o mesmo setor duas vezes continua recusado e o jeito antigo de gravar (apagar e inserir um setor) segue valido
 * contra o esquema novo, que e o que a imagem anterior faz durante o deploy.
 */
@Testcontainers
class UsuarioEmVariosSetoresMigrationIT {

    @Container
    private static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:15-alpine");

    private String banco;
    private String url;
    private JdbcTemplate jdbc;
    private UUID vendas;
    private UUID suporte;
    private UUID semSetor;
    private UUID emVendas;
    private UUID emSuporte;

    @BeforeEach
    void criarBancoNaVersaoAnterior() throws Exception {
        banco = "e255_v148_" + UUID.randomUUID().toString().replace("-", "");
        executarNoBancoAdministrativo("CREATE DATABASE " + banco);
        url = url(banco);
        jdbc = new JdbcTemplate(new DriverManagerDataSource(url, POSTGRES.getUsername(), POSTGRES.getPassword()));
        flyway(MigrationVersion.fromVersion("147")).migrate();

        vendas = criarSetor("Vendas E255");
        suporte = criarSetor("Suporte E255");
        semSetor = criarUsuario("sem-setor");
        emVendas = criarUsuario("em-vendas");
        emSuporte = criarUsuario("em-suporte");
        jdbc.update(
                "INSERT INTO usuario_setor (usuario_id, setor_id, atribuido_em) VALUES (?, ?, '2024-05-06 07:08:09+00')",
                emVendas, vendas);
        jdbc.update("INSERT INTO usuario_setor (usuario_id, setor_id) VALUES (?, ?)", emSuporte, suporte);
    }

    @AfterEach
    void removerBanco() throws Exception {
        if (banco != null) {
            executarNoBancoAdministrativo("DROP DATABASE IF EXISTS " + banco + " WITH (FORCE)");
        }
    }

    @Test
    @DisplayName("antes da V148 o banco recusa o segundo setor; depois aceita, e nenhuma linha existente muda")
    void migrationRelaxaARegraSemPerderDados() {
        assertThatThrownBy(() -> inserirVinculo(emVendas, suporte)).isInstanceOf(DuplicateKeyException.class);
        List<Map<String, Object>> antes = vinculos();

        flyway(null).migrate();

        assertThat(vinculos()).as("mesmas linhas, mesmas datas e autores").isEqualTo(antes);
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM pg_indexes WHERE indexname = 'ux_usuario_setor_usuario'", Integer.class))
                .isZero();
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM usuario_setor WHERE usuario_id = ?", Integer.class, semSetor))
                .as("quem tinha zero setor continua com zero")
                .isZero();

        inserirVinculo(emVendas, suporte);
        assertThat(jdbc.queryForList("SELECT setor_id FROM usuario_setor WHERE usuario_id = ?", UUID.class, emVendas))
                .containsExactlyInAnyOrder(vendas, suporte);
        assertThatThrownBy(() -> inserirVinculo(emVendas, suporte))
                .as("o mesmo setor duas vezes continua recusado pela chave primaria")
                .isInstanceOf(DuplicateKeyException.class);
    }

    @Test
    @DisplayName("a imagem anterior segue funcionando: apagar e inserir um setor so vale contra o esquema novo")
    void gravacaoAntigaContinuaValida() {
        flyway(null).migrate();

        jdbc.update("DELETE FROM usuario_setor WHERE usuario_id = ?", semSetor);
        inserirVinculo(semSetor, vendas);
        jdbc.update("DELETE FROM usuario_setor WHERE usuario_id = ?", emVendas);
        inserirVinculo(emVendas, suporte);

        assertThat(jdbc.queryForList("SELECT setor_id FROM usuario_setor WHERE usuario_id = ?", UUID.class, semSetor))
                .containsExactly(vendas);
        assertThat(jdbc.queryForList("SELECT setor_id FROM usuario_setor WHERE usuario_id = ?", UUID.class, emVendas))
                .containsExactly(suporte);
    }

    private List<Map<String, Object>> vinculos() {
        return jdbc.queryForList(
                "SELECT usuario_id, setor_id, atribuido_em, atribuido_por_id FROM usuario_setor ORDER BY usuario_id, setor_id");
    }

    private void inserirVinculo(UUID usuario, UUID setor) {
        jdbc.update("INSERT INTO usuario_setor (usuario_id, setor_id) VALUES (?, ?)", usuario, setor);
    }

    private UUID criarSetor(String nome) {
        return jdbc.queryForObject("INSERT INTO setor (nome) VALUES (?) RETURNING id", UUID.class, nome);
    }

    private UUID criarUsuario(String marcador) {
        UUID id = UUID.randomUUID();
        jdbc.update(
                "INSERT INTO usuario (id, nome, email, senha_hash, papel, status_presenca, ativo)"
                        + " VALUES (?, ?, ?, 'hash-sintetico', 'ATENDENTE', 'ONLINE', TRUE)",
                id, "E255 " + marcador, marcador + "@e255.invalid");
        return id;
    }

    private Flyway flyway(MigrationVersion alvo) {
        var configuracao = Flyway.configure()
                .dataSource(url, POSTGRES.getUsername(), POSTGRES.getPassword())
                .locations("classpath:db/migration")
                .placeholders(Map.of("telefone_ddi_padrao", "55"));
        if (alvo != null) {
            configuracao.target(alvo);
        }
        return configuracao.load();
    }

    private void executarNoBancoAdministrativo(String sql) throws Exception {
        try (Connection conexao = DriverManager.getConnection(
                        url("postgres"), POSTGRES.getUsername(), POSTGRES.getPassword());
                Statement comando = conexao.createStatement()) {
            comando.execute(sql);
        }
    }

    private static String url(String banco) {
        return "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/" + banco;
    }
}
