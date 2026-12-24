package com.synapse.crm.catalogo.infrastructure.persistencia;

import java.util.List;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.produto.EventoDoProduto;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * O unico {@code INSERT} em {@code produto_evento}: tela, acao em massa, importacao e foto gravam por aqui, com
 * o mesmo {@link EventoDoProduto}. Participa da transacao de quem chama (mesmo pool geral).
 */
@Component
class EventosDoProdutoJdbc {

    private static final String SQL_INSERIR = """
            INSERT INTO produto_evento (produto_id, tipo, origem, ator_id, importacao_id, alteracoes)
            VALUES (:produto, :tipo, :origem, :ator, :importacao, CAST(:alteracoes AS jsonb))""";

    private final NamedParameterJdbcTemplate jdbc;
    private final JsonDoCatalogo json;

    EventosDoProdutoJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral, JsonDoCatalogo json) {
        this.jdbc = SqlDoCatalogo.jdbc(geral);
        this.json = json;
    }

    void registrar(List<EventoDoProduto> eventos) {
        if (eventos.isEmpty()) {
            return;
        }
        jdbc.batchUpdate(SQL_INSERIR, eventos.stream().map(this::parametros).toArray(SqlParameterSource[]::new));
    }

    private SqlParameterSource parametros(EventoDoProduto evento) {
        return new MapSqlParameterSource()
                .addValue("produto", evento.produtoId())
                .addValue("tipo", evento.tipo().name())
                .addValue("origem", evento.origem().name())
                .addValue("ator", evento.atorId())
                .addValue("importacao", evento.importacaoId())
                .addValue("alteracoes", evento.alteracoes() == null ? null : json.escrever(evento.alteracoes()));
    }
}
