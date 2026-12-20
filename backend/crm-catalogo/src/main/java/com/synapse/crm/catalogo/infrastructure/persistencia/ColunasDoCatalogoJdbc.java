package com.synapse.crm.catalogo.infrastructure.persistencia;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TipoDeColuna;

/**
 * Leitura de {@code produto_coluna} usada pela importacao e pela exportacao (frente C). Isolada de proposito:
 * a frente A tem o proprio repositorio de colunas, e a integracao pode trocar este por ele.
 */
final class ColunasDoCatalogoJdbc {

    private static final String SQL = "SELECT id, chave, rotulo, tipo, opcoes::text AS opcoes, ordem, obrigatoria,"
            + " pesquisavel, visivel_para_ia, largura, ativa, fixa, origem, versao FROM produto_coluna"
            + " ORDER BY ativa DESC, ordem, chave";

    private ColunasDoCatalogoJdbc() {}

    static List<ColunaDoProduto> todas(NamedParameterJdbcTemplate jdbc, JsonDoCatalogo json) {
        return jdbc.query(SQL, new MapSqlParameterSource(), (rs, n) -> coluna(rs, json));
    }

    private static ColunaDoProduto coluna(ResultSet rs, JsonDoCatalogo json) throws SQLException {
        return new ColunaDoProduto(
                rs.getObject("id", UUID.class),
                rs.getString("chave"),
                rs.getString("rotulo"),
                TipoDeColuna.valueOf(rs.getString("tipo")),
                json.textos(rs.getString("opcoes")),
                rs.getInt("ordem"),
                rs.getBoolean("obrigatoria"),
                rs.getBoolean("pesquisavel"),
                rs.getBoolean("visivel_para_ia"),
                (Integer) rs.getObject("largura"),
                rs.getBoolean("ativa"),
                rs.getBoolean("fixa"),
                ColunaDoProduto.Origem.valueOf(rs.getString("origem")),
                rs.getInt("versao"));
    }
}
