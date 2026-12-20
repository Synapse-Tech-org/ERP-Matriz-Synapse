package com.synapse.crm.catalogo.infrastructure.persistencia;

import static com.synapse.crm.catalogo.infrastructure.persistencia.SqlDoCatalogo.uuid;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.stereotype.Repository;

import com.synapse.crm.catalogo.application.busca.EstadoDaBusca;
import com.synapse.crm.catalogo.application.busca.ReindexacaoDaBusca;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/** {@code catalogo_estado.versao_busca} e o lote da reindexacao ({@code ix_produto_reindexar}). */
@Repository
class BuscaDoCatalogoJdbc implements EstadoDaBusca, ReindexacaoDaBusca {

    private final NamedParameterJdbcTemplate jdbc;
    private final JsonDoCatalogo json;

    BuscaDoCatalogoJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral, JsonDoCatalogo json) {
        this.jdbc = SqlDoCatalogo.jdbc(geral);
        this.json = json;
    }

    @Override
    public int versaoAtual() {
        Integer versao = jdbc.queryForObject("SELECT versao_busca FROM catalogo_estado", new MapSqlParameterSource(),
                Integer.class);
        return versao == null ? 1 : versao;
    }

    @Override
    public int avancar() {
        Integer versao = jdbc.queryForObject(
                "UPDATE catalogo_estado SET versao_busca = versao_busca + 1 RETURNING versao_busca",
                new MapSqlParameterSource(), Integer.class);
        return versao == null ? 1 : versao;
    }

    @Override
    public List<Atrasado> atrasados(int versao, int limite) {
        return jdbc.query("""
                SELECT id, nome, codigo, valores::text AS valores
                  FROM produto
                 WHERE versao_busca < :versao
                 ORDER BY versao_busca, id
                 LIMIT :limite
                   FOR UPDATE SKIP LOCKED""",
                new MapSqlParameterSource("versao", versao).addValue("limite", limite),
                (rs, n) -> new Atrasado(uuid(rs, "id"), rs.getString("nome"), rs.getString("codigo"),
                        json.mapa(rs.getString("valores"))));
    }

    @Override
    public void gravar(Map<UUID, String> buscas, int versao) {
        SqlParameterSource[] lote = buscas.entrySet().stream()
                .map(e -> new MapSqlParameterSource("id", e.getKey()).addValue("busca", e.getValue())
                        .addValue("versao", versao))
                .toArray(SqlParameterSource[]::new);
        jdbc.batchUpdate("UPDATE produto SET busca = :busca, versao_busca = :versao WHERE id = :id", lote);
    }
}
