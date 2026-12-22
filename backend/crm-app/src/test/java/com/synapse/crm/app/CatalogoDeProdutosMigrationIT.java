package com.synapse.crm.app;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.flywaydb.core.Flyway;
import org.flywaydb.core.api.MigrationVersion;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/**
 * E258: a V150 aplicada sobre um banco na V149 com dados. Usa o Postgres singleton dos ITs, num banco proprio
 * (sem Spring): prova que a migration nao toca no que existia, cria as colunas padrao, a flag desligada, os
 * indices e os privilegios da role da aplicacao — e que os CHECKs e indices unicos recusam o que o desenho
 * proibe.
 */
class CatalogoDeProdutosMigrationIT extends PostgresIT {

    private String banco;
    private String url;
    private JdbcTemplate jdbc;
    private UUID usuario;

    @BeforeEach
    void criarBancoNaV149ComDados() throws Exception {
        banco = "e258_v150_" + UUID.randomUUID().toString().replace("-", "");
        executarNoBancoAdministrativo("CREATE DATABASE " + banco);
        url = "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432) + "/" + banco;
        jdbc = new JdbcTemplate(new DriverManagerDataSource(url, POSTGRES.getUsername(), POSTGRES.getPassword()));
        flyway(MigrationVersion.fromVersion("149")).migrate();
        usuario = UUID.randomUUID();
        jdbc.update("INSERT INTO usuario (id, nome, email, senha_hash, papel, status_presenca, ativo)"
                + " VALUES (?, 'E258 gestor', 'gestor@e258.invalid', 'hash-sintetico', 'GESTOR', 'ONLINE', TRUE)",
                usuario);
        jdbc.update("UPDATE feature_flag SET habilitado = TRUE WHERE chave = 'telefonia'");
    }

    @AfterEach
    void removerBanco() throws Exception {
        if (banco != null) {
            executarNoBancoAdministrativo("DROP DATABASE IF EXISTS " + banco + " WITH (FORCE)");
        }
    }

    @Test
    @DisplayName("aplica sobre base com dados sem tocar no que existia; flag desligada e cinco colunas padrao")
    void aplicaSobreBaseComDados() {
        List<Map<String, Object>> flagsAntes = flags();

        flyway(null).migrate();

        assertThat(jdbc.queryForObject("SELECT count(*) FROM usuario WHERE id = ?", Integer.class, usuario)).isOne();
        assertThat(flags()).containsAll(flagsAntes);
        assertThat(jdbc.queryForObject(
                "SELECT habilitado FROM feature_flag WHERE chave = 'automacao_produtos'", Boolean.class)).isFalse();
        assertThat(jdbc.queryForList("""
                SELECT chave, rotulo, tipo, ordem, obrigatoria, pesquisavel, visivel_para_ia, fixa, ativa, origem,
                       largura, opcoes
                  FROM produto_coluna ORDER BY ordem
                """)).containsExactly(
                coluna("nome", "Nome", "TEXTO", 10, true, true, true),
                coluna("codigo", "Código", "TEXTO", 20, false, true, true),
                coluna("preco", "Preço", "MOEDA", 30, false, false, false),
                coluna("descricao", "Descrição", "TEXTO_LONGO", 40, false, true, false),
                coluna("estoque", "Estoque", "NUMERO", 50, false, false, false));
        assertThat(jdbc.queryForMap("SELECT id, versao_busca FROM catalogo_estado"))
                .containsEntry("id", true).containsEntry("versao_busca", 1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto", Integer.class)).isZero();
    }

    @Test
    @DisplayName("flag ja ligada antes da V150 continua ligada (ON CONFLICT DO NOTHING)")
    void flagExistenteNaoEDesligada() {
        jdbc.update("INSERT INTO feature_flag (chave, habilitado, descricao) VALUES ('automacao_produtos', TRUE, 'x')");

        flyway(null).migrate();

        assertThat(jdbc.queryForObject(
                "SELECT habilitado FROM feature_flag WHERE chave = 'automacao_produtos'", Boolean.class)).isTrue();
    }

    @Test
    @DisplayName("indices do desenho existem, inclusive GIN trigram, GIN jsonb e unicos parciais")
    void indices() {
        flyway(null).migrate();

        assertThat(jdbc.queryForList("SELECT indexname FROM pg_indexes WHERE schemaname = 'public'", String.class))
                .contains("uq_produto_codigo", "uq_produto_fonte_externo", "uq_produto_importacao_linha",
                        "ix_produto_lista_nome", "ix_produto_lista_ativo_nome", "ix_produto_lista_atualizado",
                        "ix_produto_sync", "ix_produto_busca", "ix_produto_valores", "ix_produto_reindexar",
                        "uq_produto_imagem_principal", "ix_produto_imagem_produto", "ix_produto_imagem_pendente",
                        "uq_produto_importacao_ativa", "ix_produto_evento_produto");
        assertThat(jdbc.queryForObject("SELECT indexdef FROM pg_indexes WHERE indexname = 'ix_produto_busca'",
                String.class)).contains("gin", "gin_trgm_ops", "WHERE (excluido_em IS NULL)");
        assertThat(jdbc.queryForObject("SELECT indexdef FROM pg_indexes WHERE indexname = 'ix_produto_valores'",
                String.class)).contains("gin", "jsonb_path_ops");
    }

    @Test
    @DisplayName("a role da aplicacao le e escreve nas tabelas novas e usa a sequencia dos eventos")
    void privilegios() {
        flyway(null).migrate();

        for (String tabela : List.of("produto_fonte", "produto_coluna", "catalogo_estado", "produto",
                "produto_imagem", "produto_importacao", "produto_importacao_recusa", "produto_exportacao",
                "produto_acao_em_massa", "produto_evento")) {
            // Um privilegio por chamada: com a lista separada por virgula o Postgres responde "algum deles".
            for (String privilegio : List.of("SELECT", "INSERT", "UPDATE", "DELETE")) {
                assertThat(jdbc.queryForObject("SELECT has_table_privilege('synapse_app', ?, ?)",
                        Boolean.class, tabela, privilegio)).as(tabela + " " + privilegio).isTrue();
            }
        }
        assertThat(jdbc.queryForObject("SELECT has_sequence_privilege('synapse_app', 'produto_evento_id_seq', 'USAGE')",
                Boolean.class)).isTrue();
    }

    @Test
    @DisplayName("o banco recusa o que o desenho proibe")
    void restricoes() {
        flyway(null).migrate();

        assertThatThrownBy(() -> jdbc.update("INSERT INTO produto_coluna (chave, rotulo, tipo, ordem)"
                + " VALUES ('Cor', 'Cor', 'TEXTO', 60)")).as("chave fora do padrao")
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO produto_coluna (chave, rotulo, tipo, ordem)"
                + " VALUES ('cor', 'Cor', 'DATA', 60)")).as("tipo desconhecido")
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO catalogo_estado (id) VALUES (FALSE)"))
                .as("catalogo_estado tem uma linha so").isInstanceOf(DataIntegrityViolationException.class);

        UUID excluido = produto("VT-8");
        jdbc.update("UPDATE produto SET excluido_em = now() WHERE id = ?", excluido);
        produto("vt-8");
        assertThatThrownBy(() -> produto("Vt-8")).as("codigo unico sem diferenciar maiusculas entre nao excluidos")
                .isInstanceOf(DuplicateKeyException.class);
        assertThatThrownBy(() -> jdbc.update("INSERT INTO produto (nome, nome_ordem, busca, codigo_externo)"
                + " VALUES ('x', 'x', 'x', 'E-1')")).as("codigo externo exige fonte")
                .isInstanceOf(DataIntegrityViolationException.class);

        importacao("PROCESSANDO");
        importacao("CONCLUIDA");
        assertThatThrownBy(() -> importacao("PROCESSANDO")).as("uma importacao processando por instancia")
                .isInstanceOf(DuplicateKeyException.class);
    }

    private UUID produto(String codigo) {
        return jdbc.queryForObject("INSERT INTO produto (nome, nome_ordem, codigo, busca) VALUES ('Vidro', 'vidro', ?,"
                + " 'vidro') RETURNING id", UUID.class, codigo);
    }

    private void importacao(String status) {
        jdbc.update("INSERT INTO produto_importacao (status, fonte, objeto, criado_por) VALUES (?, 'CSV', 'x', ?)",
                status, usuario);
    }

    private List<Map<String, Object>> flags() {
        return jdbc.queryForList("SELECT chave, habilitado FROM feature_flag ORDER BY chave");
    }

    private static Map<String, Object> coluna(String chave, String rotulo, String tipo, int ordem,
            boolean obrigatoria, boolean pesquisavel, boolean fixa) {
        Map<String, Object> linha = new LinkedHashMap<>();
        linha.put("chave", chave);
        linha.put("rotulo", rotulo);
        linha.put("tipo", tipo);
        linha.put("ordem", ordem);
        linha.put("obrigatoria", obrigatoria);
        linha.put("pesquisavel", pesquisavel);
        linha.put("visivel_para_ia", true);
        linha.put("fixa", fixa);
        linha.put("ativa", true);
        linha.put("origem", "MANUAL");
        linha.put("largura", null);
        linha.put("opcoes", null);
        return linha;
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
        String administrativo = "jdbc:postgresql://" + POSTGRES.getHost() + ":" + POSTGRES.getMappedPort(5432)
                + "/postgres";
        try (Connection conexao = DriverManager.getConnection(
                        administrativo, POSTGRES.getUsername(), POSTGRES.getPassword());
                Statement comando = conexao.createStatement()) {
            comando.execute(sql);
        }
    }
}
