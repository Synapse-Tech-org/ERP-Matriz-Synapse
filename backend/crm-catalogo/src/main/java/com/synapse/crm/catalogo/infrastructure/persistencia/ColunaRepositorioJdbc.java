package com.synapse.crm.catalogo.infrastructure.persistencia;

import static com.synapse.crm.catalogo.infrastructure.persistencia.SqlDoCatalogo.uuid;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TipoDeColuna;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/** {@code produto_coluna} no pool geral. Toda escrita confere a versao e toca {@code atualizado_em} (ETag da IA). */
@Repository
class ColunaRepositorioJdbc implements ColunaRepositorio {

    private static final int PASSO_DA_ORDEM = 10;
    private static final String SELECT = """
            SELECT id, chave, rotulo, tipo, opcoes::text AS opcoes, ordem, obrigatoria, pesquisavel, visivel_para_ia,
                   largura, ativa, fixa, origem, versao
              FROM produto_coluna""";

    private final NamedParameterJdbcTemplate jdbc;
    private final JsonDoCatalogo json;

    ColunaRepositorioJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral, JsonDoCatalogo json) {
        this.jdbc = SqlDoCatalogo.jdbc(geral);
        this.json = json;
    }

    @Override
    public List<ColunaDoProduto> todas() {
        return jdbc.query(SELECT + " ORDER BY ativa DESC, ordem, chave", new MapSqlParameterSource(), this::coluna);
    }

    @Override
    public Optional<ColunaDoProduto> buscar(UUID id) {
        return jdbc.query(SELECT + " WHERE id = :id", new MapSqlParameterSource("id", id), this::coluna)
                .stream().findFirst();
    }

    @Override
    public Set<String> chaves() {
        return new HashSet<>(jdbc.queryForList("SELECT chave FROM produto_coluna", new MapSqlParameterSource(),
                String.class));
    }

    @Override
    public int contarAtivas() {
        Integer total = jdbc.queryForObject("SELECT count(*) FROM produto_coluna WHERE ativa",
                new MapSqlParameterSource(), Integer.class);
        return total == null ? 0 : total;
    }

    @Override
    public int proximaOrdem() {
        Integer ordem = jdbc.queryForObject("SELECT COALESCE(max(ordem), 0) + :passo FROM produto_coluna",
                new MapSqlParameterSource("passo", PASSO_DA_ORDEM), Integer.class);
        return ordem == null ? PASSO_DA_ORDEM : ordem;
    }

    @Override
    public ColunaDoProduto inserir(ColunaDoProduto coluna) {
        jdbc.update("""
                INSERT INTO produto_coluna (id, chave, rotulo, tipo, opcoes, ordem, obrigatoria, pesquisavel,
                                            visivel_para_ia, largura, ativa, fixa, origem)
                VALUES (:id, :chave, :rotulo, :tipo, CAST(:opcoes AS jsonb), :ordem, :obrigatoria, :pesquisavel,
                        :visivelParaIa, :largura, :ativa, :fixa, :origem)""", parametros(coluna));
        return buscar(coluna.id()).orElseThrow();
    }

    @Override
    public Optional<ColunaDoProduto> atualizar(ColunaDoProduto coluna, int versaoEsperada) {
        int linhas = jdbc.update("""
                UPDATE produto_coluna
                   SET rotulo = :rotulo, tipo = :tipo, opcoes = CAST(:opcoes AS jsonb), ordem = :ordem,
                       obrigatoria = :obrigatoria, pesquisavel = :pesquisavel, visivel_para_ia = :visivelParaIa,
                       largura = :largura, ativa = :ativa, versao = versao + 1, atualizado_em = now()
                 WHERE id = :id AND versao = :versaoEsperada""",
                parametros(coluna).addValue("versaoEsperada", versaoEsperada));
        return linhas == 0 ? Optional.empty() : buscar(coluna.id());
    }

    private MapSqlParameterSource parametros(ColunaDoProduto coluna) {
        return new MapSqlParameterSource()
                .addValue("id", coluna.id())
                .addValue("chave", coluna.chave())
                .addValue("rotulo", coluna.rotulo())
                .addValue("tipo", coluna.tipo().name())
                .addValue("opcoes", coluna.tipo().aceitaOpcoes() ? json.escrever(coluna.opcoes()) : null)
                .addValue("ordem", coluna.ordem())
                .addValue("obrigatoria", coluna.obrigatoria())
                .addValue("pesquisavel", coluna.pesquisavel())
                .addValue("visivelParaIa", coluna.visivelParaIa())
                .addValue("largura", coluna.largura())
                .addValue("ativa", coluna.ativa())
                .addValue("fixa", coluna.fixa())
                .addValue("origem", coluna.origem().name());
    }

    private ColunaDoProduto coluna(ResultSet rs, int linha) throws SQLException {
        Integer largura = rs.getObject("largura", Integer.class);
        return new ColunaDoProduto(uuid(rs, "id"), rs.getString("chave"), rs.getString("rotulo"),
                TipoDeColuna.valueOf(rs.getString("tipo")), json.textos(rs.getString("opcoes")), rs.getInt("ordem"),
                rs.getBoolean("obrigatoria"), rs.getBoolean("pesquisavel"), rs.getBoolean("visivel_para_ia"),
                largura, rs.getBoolean("ativa"), rs.getBoolean("fixa"),
                ColunaDoProduto.Origem.valueOf(rs.getString("origem")), rs.getInt("versao"));
    }
}
