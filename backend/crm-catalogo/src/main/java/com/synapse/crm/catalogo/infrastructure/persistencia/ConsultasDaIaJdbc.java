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
    /**
     * {@code word_similarity} custa ~20 µs por termo em textos de busca reais: ranquear 2.000 candidatos com 4
     * termos levava 170 ms. Os candidatos sao pre-ordenados pelo que e barato (codigo exato, quantos termos
     * casam, nome) e so os primeiros recebem a relevancia completa do desenho.
     */
    private static final int PRE_SELECAO = 100;
    private static final String CODIGO_EXATO = "(%1$s.codigo IS NOT NULL AND upper(%1$s.codigo) = upper(:pergunta))";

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
                .addValue("bonusTodos", BONUS_TODOS_OS_TERMOS).addValue("preSelecao", Math.max(PRE_SELECAO, limite));
        for (int i = 0; i < termos.size(); i++) {
            parametros.addValue("like" + i, "%" + termos.get(i) + "%").addValue("termo" + i, termos.get(i));
        }
        String sql = "WITH c AS (" + candidatos(termos.size(), todosOsTermos, excluir, teto, parametros) + "),"
                + " r AS (SELECT c.id, c.nome_ordem, c.busca, c.imagem_principal_id, " + CODIGO_EXATO.formatted("c")
                + " AS codigo_exato FROM c ORDER BY codigo_exato DESC, " + soma(termos.size(), "(c.busca LIKE :like%d)::int")
                + " DESC, c.nome_ordem, c.id LIMIT :preSelecao)"
                + " SELECT p.id, p.nome, p.codigo, p.valores::text AS valores, i.miniaturas->>'g' AS miniatura, "
                + soma(termos.size(), "word_similarity(:termo%d, r.busca)")
                + " + CASE WHEN r.codigo_exato THEN :bonusCodigo ELSE 0 END"
                + " + CASE WHEN " + todos(termos.size(), "r") + " THEN :bonusTodos ELSE 0 END AS relevancia"
                + " FROM r JOIN produto p ON p.id = r.id"
                + " LEFT JOIN produto_imagem i ON i.id = r.imagem_principal_id AND i.status = 'PRONTA'"
                + " ORDER BY relevancia DESC, r.nome_ordem, r.id LIMIT :limite";
        return jdbc.query(sql, parametros, (rs, n) -> new Candidato(uuid(rs, "id"), rs.getString("nome"),
                rs.getString("codigo"), json.mapa(rs.getString("valores")), rs.getString("miniatura"),
                rs.getDouble("relevancia")));
    }

    /** Casam pelo GIN trigram (cada termo um {@code LIKE}) ou pelo codigo exato; so ativos. */
    private static String candidatos(int termos, boolean todosOsTermos, Collection<UUID> excluir, int teto,
            MapSqlParameterSource parametros) {
        String casamento = todosOsTermos ? todos(termos, "p") : juntar(termos, "p.busca LIKE :like%d", " OR ");
        StringBuilder sql = new StringBuilder("SELECT p.id, p.nome_ordem, p.codigo, p.busca, p.imagem_principal_id"
                + " FROM produto p WHERE p.ativo AND p.excluido_em IS NULL AND ((" + casamento + ") OR "
                + CODIGO_EXATO.formatted("p") + ")");
        if (!excluir.isEmpty()) {
            sql.append(" AND p.id NOT IN (:excluir)");
            parametros.addValue("excluir", excluir);
        }
        if (!todosOsTermos) {
            sql.append(" LIMIT :teto");
            parametros.addValue("teto", teto);
        }
        return sql.toString();
    }

    private static String todos(int termos, String alias) {
        return juntar(termos, alias + ".busca LIKE :like%d", " AND ");
    }

    private static String soma(int termos, String modelo) {
        return "(" + juntar(termos, modelo, " + ") + ")";
    }

    private static String juntar(int termos, String modelo, String separador) {
        List<String> partes = new ArrayList<>();
        for (int i = 0; i < termos; i++) {
            partes.add(modelo.formatted(i));
        }
        return String.join(separador, partes);
    }

    @Override
    public List<Alterado> alterados(Instant desde, UUID apos, boolean soAtivos, int limite) {
        String filtro = soAtivos ? " AND p.ativo AND p.excluido_em IS NULL" : "";
        return jdbc.query("SELECT p.id, p.nome, p.codigo, p.valores::text AS valores, p.ativo,"
                        + " p.excluido_em IS NOT NULL AS excluido, i.miniaturas->>'g' AS miniatura, p.atualizado_em"
                        + " FROM produto p" + SqlDoCatalogo.JUNTAR_IMAGEM
                        + " WHERE (p.atualizado_em, p.id) > (:desde, :apos)" + filtro
                        + " ORDER BY p.atualizado_em, p.id LIMIT :limite",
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
