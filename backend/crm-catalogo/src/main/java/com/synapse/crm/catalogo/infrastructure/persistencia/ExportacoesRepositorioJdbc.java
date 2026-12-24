package com.synapse.crm.catalogo.infrastructure.persistencia;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.exportacao.Exportacao;
import com.synapse.crm.catalogo.application.exportacao.ExportacoesRepositorio;
import com.synapse.crm.catalogo.application.produto.FiltroDeProdutos;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/** {@code produto_exportacao} no pool geral. O filtro e gravado como foi pedido ({@link FiltroDeProdutos#comoMapa()}). */
@Repository
@Transactional
class ExportacoesRepositorioJdbc implements ExportacoesRepositorio {

    private static final String COLUNAS = "id, formato, status, filtro::text AS filtro, objeto, total, processadas,"
            + " erro, criado_por, criado_em, concluida_em";

    private static final String SQL_REIVINDICAR = "UPDATE produto_exportacao SET status = 'PROCESSANDO', lease_ate = :ate"
            + " WHERE id = (SELECT id FROM produto_exportacao WHERE status IN ('PENDENTE', 'PROCESSANDO')"
            + " AND (lease_ate IS NULL OR lease_ate < :agora) ORDER BY criado_em, id LIMIT 1 FOR UPDATE SKIP LOCKED)"
            + " RETURNING " + COLUNAS;

    private final NamedParameterJdbcTemplate jdbc;
    private final JsonDoCatalogo json;

    ExportacoesRepositorioJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral, JsonDoCatalogo json) {
        this.jdbc = SqlDoCatalogo.jdbc(geral);
        this.json = json;
    }

    @Override
    public void criar(UUID id, FormatoDePlanilha formato, FiltroDeProdutos filtro, UUID criadoPor) {
        jdbc.update("INSERT INTO produto_exportacao (id, formato, status, filtro, criado_por)"
                + " VALUES (:id, :formato, 'PENDENTE', CAST(:filtro AS jsonb), :criadoPor)",
                new MapSqlParameterSource("id", id).addValue("formato", formato.name())
                        .addValue("filtro", json.escrever(filtro.comoMapa())).addValue("criadoPor", criadoPor));
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<Exportacao> buscar(UUID id) {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_exportacao WHERE id = :id",
                new MapSqlParameterSource("id", id), this::exportacao).stream().findFirst();
    }

    @Override
    @Transactional(readOnly = true)
    public int emAndamentoDe(UUID criadoPor) {
        Integer total = jdbc.queryForObject("SELECT count(*) FROM produto_exportacao WHERE criado_por = :criadoPor"
                + " AND status IN ('PENDENTE', 'PROCESSANDO')", new MapSqlParameterSource("criadoPor", criadoPor),
                Integer.class);
        return total == null ? 0 : total;
    }

    @Override
    public Optional<Exportacao> reivindicar(Instant agora, Instant leaseAte) {
        return jdbc.query(SQL_REIVINDICAR, new MapSqlParameterSource("agora", Timestamp.from(agora))
                .addValue("ate", Timestamp.from(leaseAte)), this::exportacao).stream().findFirst();
    }

    @Override
    public void registrarTotal(UUID id, int total) {
        jdbc.update("UPDATE produto_exportacao SET total = :total, processadas = 0 WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("total", total));
    }

    @Override
    public void registrarProgresso(UUID id, int processadas, Instant leaseAte) {
        jdbc.update("UPDATE produto_exportacao SET processadas = :processadas, lease_ate = :ate WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("processadas", processadas)
                        .addValue("ate", Timestamp.from(leaseAte)));
    }

    @Override
    public void concluir(UUID id, String objeto, Instant agora) {
        jdbc.update("UPDATE produto_exportacao SET status = 'CONCLUIDA', objeto = :objeto, concluida_em = :agora,"
                + " lease_ate = NULL WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("objeto", objeto).addValue("agora", Timestamp.from(agora)));
    }

    @Override
    public void falhar(UUID id, String erro, Instant agora) {
        jdbc.update("UPDATE produto_exportacao SET status = 'FALHOU', erro = :erro, concluida_em = :agora,"
                + " lease_ate = NULL WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("erro", erro).addValue("agora", Timestamp.from(agora)));
    }

    @Override
    public void adiar(UUID id, Instant ate) {
        jdbc.update("UPDATE produto_exportacao SET lease_ate = :ate WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("ate", Timestamp.from(ate)));
    }

    @Override
    @Transactional(readOnly = true)
    public List<Exportacao> expiradas(Instant limite, int maximo) {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_exportacao WHERE status = 'CONCLUIDA'"
                + " AND objeto IS NOT NULL AND concluida_em < :limite ORDER BY concluida_em LIMIT :maximo",
                new MapSqlParameterSource("limite", Timestamp.from(limite)).addValue("maximo", maximo),
                this::exportacao);
    }

    @Override
    public void esquecerArquivo(UUID id) {
        jdbc.update("UPDATE produto_exportacao SET objeto = NULL WHERE id = :id", new MapSqlParameterSource("id", id));
    }

    private Exportacao exportacao(ResultSet rs, int n) throws SQLException {
        return new Exportacao(
                rs.getObject("id", UUID.class),
                FormatoDePlanilha.valueOf(rs.getString("formato")),
                rs.getString("status"),
                FiltroDeProdutos.deMapa(json.mapa(rs.getString("filtro"))),
                rs.getString("objeto"),
                (Integer) rs.getObject("total"),
                rs.getInt("processadas"),
                rs.getString("erro"),
                rs.getObject("criado_por", UUID.class),
                ImportacoesRepositorioJdbc.instante(rs, "criado_em"),
                ImportacoesRepositorioJdbc.instante(rs, "concluida_em"));
    }
}
