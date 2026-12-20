package com.synapse.crm.catalogo.infrastructure.persistencia;

import static com.synapse.crm.catalogo.infrastructure.persistencia.SqlDoCatalogo.instante;
import static com.synapse.crm.catalogo.infrastructure.persistencia.SqlDoCatalogo.uuid;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import com.synapse.crm.catalogo.application.busca.ConsultasDaIa;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Leituras do contrato interno. A busca casa candidatos pelo GIN trigram ({@code LIKE '%termo%'} por termo, ou
 * pelo codigo exato via {@code uq_produto_codigo}) e so ranqueia esse conjunto; a sincronizacao anda por
 * {@code ix_produto_sync}, que inclui excluidos (lapides).
 */
@Repository
class ConsultasDaIaJdbc implements ConsultasDaIa {

    private static final double BONUS_CODIGO = 1.0;
    private static final double BONUS_TODOS_OS_TERMOS = 0.3;

    private final NamedParameterJdbcTemplate jdbc;
    private final JsonDoCatalogo json;

    ConsultasDaIaJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral, JsonDoCatalogo json) {
        this.jdbc = SqlDoCatalogo.jdbc(geral);
        this.json = json;
    }

    @Override
    public List<Candidato> buscar(List<String> termos, String pergunta, boolean todosOsTermos, Collection<UUID> excluir,
            int teto, int limite) {
        MapSqlParameterSource parametros = new MapSqlParameterSource("pergunta", pergunta)
                .addValue("limite", limite).addValue("bonusCodigo", BONUS_CODIGO)
                .addValue("bonusTodos", BONUS_TODOS_OS_TERMOS);
        List<String> likes = new ArrayList<>();
        List<String> similaridades = new ArrayList<>();
        for (int i = 0; i < termos.size(); i++) {
            parametros.addValue("like" + i, "%" + termos.get(i) + "%").addValue("termo" + i, termos.get(i));
            likes.add("c.busca LIKE :like" + i);
            similaridades.add("word_similarity(:termo" + i + ", c.busca)");
        }
        String todos = String.join(" AND ", likes);
        String casamento = todosOsTermos ? todos : String.join(" OR ", likes);
        StringBuilder candidatos = new StringBuilder("""
                SELECT c.id, c.nome, c.nome_ordem, c.codigo, c.valores, c.busca, c.imagem_principal_id
                  FROM produto c
                 WHERE c.ativo AND c.excluido_em IS NULL
                   AND ((""").append(casamento).append(") OR (c.codigo IS NOT NULL AND upper(c.codigo) = upper(:pergunta)))");
        if (!excluir.isEmpty()) {
            candidatos.append(" AND c.id NOT IN (:excluir)");
            parametros.addValue("excluir", excluir);
        }
        if (!todosOsTermos) {
            candidatos.append(" LIMIT :teto");
            parametros.addValue("teto", teto);
        }
        String sql = "WITH c AS (" + candidatos + """
                )
                SELECT c.id, c.nome, c.codigo, c.valores::text AS valores, i.miniaturas->>'g' AS miniatura,
                       (""" + String.join(" + ", similaridades) + """
                       )
                       + CASE WHEN c.codigo IS NOT NULL AND upper(c.codigo) = upper(:pergunta) THEN :bonusCodigo ELSE 0 END
                       + CASE WHEN """ + todos + """
                        THEN :bonusTodos ELSE 0 END AS relevancia
                  FROM c LEFT JOIN produto_imagem i ON i.id = c.imagem_principal_id AND i.status = 'PRONTA'
                 ORDER BY relevancia DESC, c.nome_ordem, c.id
                 LIMIT :limite""";
        return jdbc.query(sql, parametros, (rs, n) -> new Candidato(uuid(rs, "id"), rs.getString("nome"),
                rs.getString("codigo"), json.mapa(rs.getString("valores")), rs.getString("miniatura"),
                rs.getDouble("relevancia")));
    }

    @Override
    public List<Alterado> alterados(Instant desde, UUID apos, boolean soAtivos, int limite) {
        String filtro = soAtivos ? " AND p.ativo AND p.excluido_em IS NULL" : "";
        return jdbc.query("""
                SELECT p.id, p.nome, p.codigo, p.valores::text AS valores, p.ativo, p.excluido_em IS NOT NULL AS excluido,
                       i.miniaturas->>'g' AS miniatura, p.atualizado_em
                  FROM produto p""" + SqlDoCatalogo.JUNTAR_IMAGEM + """
                 WHERE (p.atualizado_em, p.id) > (:desde, :apos)""" + filtro + """
                 ORDER BY p.atualizado_em, p.id
                 LIMIT :limite""",
                new MapSqlParameterSource("desde", instante(desde)).addValue("apos", apos).addValue("limite", limite),
                (rs, n) -> new Alterado(uuid(rs, "id"), rs.getString("nome"), rs.getString("codigo"),
                        json.mapa(rs.getString("valores")), rs.getBoolean("ativo"), rs.getBoolean("excluido"),
                        rs.getString("miniatura"), instante(rs, "atualizado_em")));
    }

    @Override
    public EstadoDoCatalogo estado() {
        return jdbc.queryForObject("""
                SELECT (SELECT max(atualizado_em) FROM produto) AS ultima_alteracao,
                       (SELECT count(*) FROM produto) AS produtos,
                       (SELECT max(atualizado_em) FROM produto_coluna) AS ultima_coluna,
                       now() AS agora""",
                new MapSqlParameterSource(),
                (rs, n) -> new EstadoDoCatalogo(instante(rs, "ultima_alteracao"), rs.getLong("produtos"),
                        instante(rs, "ultima_coluna"), instante(rs, "agora")));
    }
}
