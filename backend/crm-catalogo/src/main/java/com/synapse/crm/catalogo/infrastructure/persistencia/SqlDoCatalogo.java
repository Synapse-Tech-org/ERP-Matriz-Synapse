package com.synapse.crm.catalogo.infrastructure.persistencia;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

import com.synapse.crm.catalogo.application.produto.CriterioDeProdutos;
import com.synapse.crm.catalogo.application.produto.FiltroDeProdutos.Foto;

/** Pedacos de SQL e conversoes que os adaptadores JDBC do catalogo compartilham. */
final class SqlDoCatalogo {

    /** Imagem principal pronta; {@code p} e {@code g} sao as variantes da tela e da IA. */
    static final String JUNTAR_IMAGEM =
            " LEFT JOIN produto_imagem i ON i.id = p.imagem_principal_id AND i.status = 'PRONTA'";

    private SqlDoCatalogo() {}

    static NamedParameterJdbcTemplate jdbc(DataSource geral) {
        return new NamedParameterJdbcTemplate(geral);
    }

    /**
     * {@code WHERE} de um {@link CriterioDeProdutos} sobre o alias {@code p}, sempre so nao excluidos. Cada termo
     * e um {@code LIKE} separado: o GIN trigram nao atende {@code LIKE ALL(array)}. Os termos so tem letras e
     * digitos ({@code TextoDeBusca.termos}), entao nao ha curinga para escapar.
     */
    static String onde(CriterioDeProdutos criterio, MapSqlParameterSource parametros, JsonDoCatalogo json) {
        StringBuilder sql = new StringBuilder(" p.excluido_em IS NULL");
        if (criterio.ativo() != null) {
            sql.append(" AND p.ativo = :ativo");
            parametros.addValue("ativo", criterio.ativo());
        }
        if (criterio.foto() != null) {
            sql.append(criterio.foto() == Foto.COM
                    ? " AND p.imagem_principal_id IS NOT NULL"
                    : " AND p.imagem_principal_id IS NULL");
        }
        for (int i = 0; i < criterio.termos().size(); i++) {
            sql.append(" AND p.busca LIKE :termo").append(i);
            parametros.addValue("termo" + i, "%" + criterio.termos().get(i) + "%");
        }
        if (!criterio.contem().isEmpty()) {
            sql.append(" AND p.valores @> CAST(:contem AS jsonb)");
            parametros.addValue("contem", json.escrever(criterio.contem()));
        }
        return sql.toString();
    }

    static OffsetDateTime instante(Instant instante) {
        return instante == null ? null : instante.atOffset(ZoneOffset.UTC);
    }

    static Instant instante(ResultSet rs, String coluna) throws SQLException {
        OffsetDateTime valor = rs.getObject(coluna, OffsetDateTime.class);
        return valor == null ? null : valor.toInstant();
    }

    static UUID uuid(ResultSet rs, String coluna) throws SQLException {
        return rs.getObject(coluna, UUID.class);
    }
}
