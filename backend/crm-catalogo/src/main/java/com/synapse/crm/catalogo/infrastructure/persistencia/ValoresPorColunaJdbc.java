package com.synapse.crm.catalogo.infrastructure.persistencia;

import java.util.Collection;
import java.util.List;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import com.synapse.crm.catalogo.application.coluna.ValoresPorColuna;
import com.synapse.crm.catalogo.domain.TipoDeColuna;
import com.synapse.crm.catalogo.domain.ValoresDoProduto;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * As regras de compatibilidade de {@link ValoresDoProduto}, em SQL, para contar sem trazer 100 mil produtos para
 * a memoria. {@code valores -> :chave IS NOT NULL} no lugar do operador {@code ?}, que o JDBC confunde com
 * parametro. Casts numericos ficam dentro de {@code CASE}: o SQL nao garante a ordem de um {@code AND}.
 */
@Repository
class ValoresPorColunaJdbc implements ValoresPorColuna {

    private static final String VALOR = "(valores -> :chave)";
    private static final String TEXTO = "(valores ->> :chave)";
    private static final String NUMERO = "CASE WHEN jsonb_typeof(" + VALOR + ") = 'number' THEN %s ELSE FALSE END";
    private static final String NAO_EXCLUIDOS_COM_VALOR =
            "SELECT count(*) FROM produto WHERE excluido_em IS NULL AND " + VALOR + " IS NOT NULL";

    private final NamedParameterJdbcTemplate jdbc;

    ValoresPorColunaJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral) {
        this.jdbc = SqlDoCatalogo.jdbc(geral);
    }

    @Override
    public long contarIncompativeis(String chave, TipoDeColuna novoTipo, List<String> opcoes) {
        MapSqlParameterSource parametros = new MapSqlParameterSource("chave", chave).addValue("opcoes", opcoes);
        return contar(NAO_EXCLUIDOS_COM_VALOR + " AND NOT (" + compativel(novoTipo) + ")", parametros);
    }

    @Override
    public int converterParaTexto(String chave) {
        return jdbc.update("""
                UPDATE produto
                   SET valores = jsonb_set(valores, ARRAY[CAST(:chave AS text)], to_jsonb(valores ->> :chave)),
                       versao = versao + 1, atualizado_em = now()
                 WHERE jsonb_typeof(valores -> :chave) IN ('number', 'boolean')""",
                new MapSqlParameterSource("chave", chave));
    }

    @Override
    public long contarComOpcoes(String chave, Collection<String> opcoes) {
        return contar(NAO_EXCLUIDOS_COM_VALOR + " AND " + TEXTO + " IN (:opcoes)",
                new MapSqlParameterSource("chave", chave).addValue("opcoes", opcoes));
    }

    @Override
    public long contarSemValor(String chave) {
        return contar("SELECT count(*) FROM produto WHERE excluido_em IS NULL AND " + VALOR + " IS NULL",
                new MapSqlParameterSource("chave", chave));
    }

    private static String compativel(TipoDeColuna tipo) {
        return switch (tipo) {
            case TEXTO -> textoAte(ValoresDoProduto.MAXIMO_TEXTO);
            case TEXTO_LONGO -> textoAte(ValoresDoProduto.MAXIMO_TEXTO_LONGO);
            case NUMERO -> NUMERO.formatted("abs(" + TEXTO + "::numeric) < " + ValoresDoProduto.NUMERO_LIMITE.toPlainString());
            case MOEDA -> NUMERO.formatted(TEXTO + "::numeric BETWEEN 0 AND " + ValoresDoProduto.MOEDA_MAXIMA.toPlainString()
                    + " AND " + TEXTO + "::numeric = round(" + TEXTO + "::numeric, 2)");
            case SIM_NAO -> "jsonb_typeof(" + VALOR + ") = 'boolean'";
            case LISTA -> "jsonb_typeof(" + VALOR + ") = 'string' AND " + TEXTO + " IN (:opcoes)";
            case URL -> "jsonb_typeof(" + VALOR + ") = 'string' AND length(" + TEXTO + ") <= " + ValoresDoProduto.MAXIMO_URL
                    + " AND " + TEXTO + " ~* '^https?://[^[:space:]]+$'";
        };
    }

    /** Numero e booleano cabem em texto (sao convertidos); lista e objeto nao. */
    private static String textoAte(int maximo) {
        return "jsonb_typeof(" + VALOR + ") IN ('string', 'number', 'boolean') AND length(" + TEXTO + ") <= " + maximo;
    }

    private long contar(String sql, MapSqlParameterSource parametros) {
        Long total = jdbc.queryForObject(sql, parametros, Long.class);
        return total == null ? 0 : total;
    }
}
