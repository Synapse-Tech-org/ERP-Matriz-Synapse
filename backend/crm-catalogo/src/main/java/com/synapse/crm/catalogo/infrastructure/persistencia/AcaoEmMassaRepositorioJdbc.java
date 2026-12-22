package com.synapse.crm.catalogo.infrastructure.persistencia;

import static com.synapse.crm.catalogo.infrastructure.persistencia.SqlDoCatalogo.instante;
import static com.synapse.crm.catalogo.infrastructure.persistencia.SqlDoCatalogo.uuid;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import com.synapse.crm.catalogo.application.massa.AcaoAgendada;
import com.synapse.crm.catalogo.application.massa.AcaoEmMassa;
import com.synapse.crm.catalogo.application.massa.AcaoEmMassaRepositorio;
import com.synapse.crm.catalogo.application.produto.FiltroDeProdutos;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * {@code produto_acao_em_massa} no molde da finalizacao em massa (V94): reivindicacao por
 * {@code UPDATE ... WHERE id = (SELECT ... FOR UPDATE SKIP LOCKED)} com lease, para duas replicas nunca
 * processarem a mesma acao ao mesmo tempo.
 */
@Repository
class AcaoEmMassaRepositorioJdbc implements AcaoEmMassaRepositorio {

    private static final String COLUNAS =
            "id, acao, filtro::text AS filtro, status, cursor_id, total, processadas, criado_por, criado_em, concluida_em";
    private static final String TOCAR = "versao = versao + 1, atualizado_em = now(), atualizado_por = :ator";

    private final NamedParameterJdbcTemplate jdbc;
    private final JsonDoCatalogo json;

    AcaoEmMassaRepositorioJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral, JsonDoCatalogo json) {
        this.jdbc = SqlDoCatalogo.jdbc(geral);
        this.json = json;
    }

    @Override
    public List<UUID> aplicar(AcaoEmMassa acao, Collection<UUID> ids, UUID ator) {
        String mudanca = switch (acao) {
            case ATIVAR -> "ativo = TRUE, " + TOCAR + " WHERE NOT ativo AND";
            case DESATIVAR -> "ativo = FALSE, " + TOCAR + " WHERE ativo AND";
            case EXCLUIR -> "excluido_em = now(), " + TOCAR + " WHERE";
        };
        return jdbc.queryForList("UPDATE produto SET " + mudanca + " excluido_em IS NULL AND id IN (:ids) RETURNING id",
                new MapSqlParameterSource("ids", ids).addValue("ator", ator), UUID.class);
    }

    @Override
    public UUID agendar(AcaoEmMassa acao, FiltroDeProdutos filtro, long total, UUID ator) {
        return jdbc.queryForObject("""
                INSERT INTO produto_acao_em_massa (acao, filtro, status, total, criado_por)
                VALUES (:acao, CAST(:filtro AS jsonb), 'PENDENTE', :total, :ator) RETURNING id""",
                new MapSqlParameterSource("acao", acao.name()).addValue("filtro", json.escrever(filtro.comoMapa()))
                        .addValue("total", total).addValue("ator", ator),
                UUID.class);
    }

    @Override
    public Optional<AcaoAgendada> buscar(UUID id) {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_acao_em_massa WHERE id = :id",
                new MapSqlParameterSource("id", id), this::acao).stream().findFirst();
    }

    @Override
    public Optional<AcaoAgendada> reivindicar(Duration lease) {
        return jdbc.query("""
                UPDATE produto_acao_em_massa
                   SET status = 'PROCESSANDO', lease_ate = now() + make_interval(secs => :segundos)
                 WHERE id = (SELECT id FROM produto_acao_em_massa
                              WHERE status IN ('PENDENTE', 'PROCESSANDO') AND (lease_ate IS NULL OR lease_ate < now())
                              ORDER BY criado_em LIMIT 1
                                FOR UPDATE SKIP LOCKED)
                """ + " RETURNING " + COLUNAS,
                new MapSqlParameterSource("segundos", lease.toSeconds()), this::acao).stream().findFirst();
    }

    @Override
    public void avancar(UUID id, UUID cursor, int processadas, boolean concluida) {
        jdbc.update("""
                UPDATE produto_acao_em_massa
                   SET cursor_id = :cursor, processadas = :processadas, lease_ate = NULL,
                       status = CASE WHEN :concluida THEN 'CONCLUIDA' ELSE status END,
                       concluida_em = CASE WHEN :concluida THEN now() ELSE NULL END
                 WHERE id = :id""",
                new MapSqlParameterSource("id", id).addValue("cursor", cursor).addValue("processadas", processadas)
                        .addValue("concluida", concluida));
    }

    @Override
    public void falhar(UUID id) {
        jdbc.update("UPDATE produto_acao_em_massa SET status = 'FALHOU', lease_ate = NULL, concluida_em = now() "
                + "WHERE id = :id", new MapSqlParameterSource("id", id));
    }

    private AcaoAgendada acao(ResultSet rs, int linha) throws SQLException {
        return new AcaoAgendada(uuid(rs, "id"), AcaoEmMassa.valueOf(rs.getString("acao")),
                FiltroDeProdutos.deMapa(json.mapa(rs.getString("filtro"))), rs.getString("status"),
                uuid(rs, "cursor_id"), rs.getLong("total"), rs.getInt("processadas"), uuid(rs, "criado_por"),
                instante(rs, "criado_em"), instante(rs, "concluida_em"));
    }
}
