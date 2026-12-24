package com.synapse.crm.catalogo.infrastructure.persistencia;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import javax.sql.DataSource;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.importacao.Importacao;
import com.synapse.crm.catalogo.application.importacao.ImportacoesRepositorio;
import com.synapse.crm.catalogo.domain.ModoDeImportacao;
import com.synapse.crm.catalogo.domain.StatusDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.FonteDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao.DestinoDaColuna;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * {@code produto_importacao} no pool geral. Toda chamada roda em transacao (a de quem chama ou uma propria): sem
 * transacao a conexao nao recebe {@code SET LOCAL ROLE synapse_app}.
 */
@Repository
@Transactional
class ImportacoesRepositorioJdbc implements ImportacoesRepositorio {

    private static final TypeReference<List<DestinoDaColuna>> DESTINOS = new TypeReference<>() {};
    private static final String COLUNAS = "id, status, fonte, objeto, aba, cabecalho::text AS cabecalho,"
            + " mapeamento::text AS mapeamento, modo, total, processadas, criadas, atualizadas, recusadas,"
            + " linha_checkpoint, cancelamento_solicitado, erro, criado_por, criado_em, iniciada_em, concluida_em";

    private static final String SQL_REIVINDICAR = "UPDATE produto_importacao SET lease_ate = :ate, atualizado_em = :agora"
            + " WHERE id = (SELECT id FROM produto_importacao WHERE status = 'PROCESSANDO'"
            + " AND (lease_ate IS NULL OR lease_ate < :agora) ORDER BY iniciada_em, id LIMIT 1 FOR UPDATE SKIP LOCKED)"
            + " RETURNING " + COLUNAS;

    private static final String SQL_AVANCAR = "UPDATE produto_importacao SET linha_checkpoint = :novo,"
            + " processadas = processadas + :processadas, criadas = criadas + :criadas,"
            + " atualizadas = atualizadas + :atualizadas, recusadas = recusadas + :recusadas, atualizado_em = :agora"
            + " WHERE id = :id AND linha_checkpoint = :esperado AND status = 'PROCESSANDO'";

    private static final String SQL_RECUSA = "INSERT INTO produto_importacao_recusa (importacao_id, linha, motivo, celulas)"
            + " VALUES (?, ?, ?, CAST(? AS jsonb)) ON CONFLICT (importacao_id, linha) DO NOTHING";

    private final NamedParameterJdbcTemplate jdbc;
    private final JsonDoCatalogo json;

    ImportacoesRepositorioJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral, ObjectMapper mapper) {
        this.jdbc = new NamedParameterJdbcTemplate(new JdbcTemplate(geral));
        this.json = new JsonDoCatalogo(mapper);
    }

    @Override
    public void criar(UUID id, FonteDaImportacao fonte, String nomeArquivo, String objeto, UUID criadoPor) {
        jdbc.update("INSERT INTO produto_importacao (id, status, fonte, nome_arquivo, objeto, criado_por)"
                + " VALUES (:id, 'ENVIADA', :fonte, :nome, :objeto, :criadoPor)",
                new MapSqlParameterSource("id", id).addValue("fonte", fonte.name()).addValue("nome", nomeArquivo)
                        .addValue("objeto", objeto).addValue("criadoPor", criadoPor));
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<Importacao> buscar(UUID id) {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_importacao WHERE id = :id",
                new MapSqlParameterSource("id", id), this::importacao).stream().findFirst();
    }

    @Override
    @Transactional(readOnly = true)
    public int abertasDe(UUID criadoPor) {
        Integer total = jdbc.queryForObject("SELECT count(*) FROM produto_importacao WHERE criado_por = :criadoPor"
                + " AND status IN ('ENVIADA', 'ANALISADA')", new MapSqlParameterSource("criadoPor", criadoPor),
                Integer.class);
        return total == null ? 0 : total;
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<Importacao> ativa() {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_importacao WHERE status = 'PROCESSANDO'",
                new MapSqlParameterSource(), this::importacao).stream().findFirst();
    }

    @Override
    public void registrarAnalise(UUID id, String aba, List<String> cabecalho) {
        jdbc.update("UPDATE produto_importacao SET aba = :aba, cabecalho = CAST(:cabecalho AS jsonb),"
                + " mapeamento = NULL, modo = NULL, status = 'ENVIADA', atualizado_em = now()"
                + " WHERE id = :id AND status IN ('ENVIADA', 'ANALISADA')",
                new MapSqlParameterSource("id", id).addValue("aba", aba)
                        .addValue("cabecalho", json.escrever(cabecalho)));
    }

    @Override
    public void registrarMapeamento(UUID id, List<DestinoDaColuna> mapeamento, ModoDeImportacao modo) {
        jdbc.update("UPDATE produto_importacao SET mapeamento = CAST(:mapeamento AS jsonb), modo = :modo,"
                + " status = 'ANALISADA', atualizado_em = now() WHERE id = :id AND status IN ('ENVIADA', 'ANALISADA')",
                new MapSqlParameterSource("id", id).addValue("mapeamento", json.escrever(mapeamento))
                        .addValue("modo", modo.name()));
    }

    @Override
    public boolean iniciar(UUID id, Instant agora) {
        try {
            return jdbc.update("UPDATE produto_importacao SET status = 'PROCESSANDO', iniciada_em = :agora,"
                    + " lease_ate = NULL, atualizado_em = :agora WHERE id = :id AND status = 'ANALISADA'",
                    new MapSqlParameterSource("id", id).addValue("agora", Timestamp.from(agora))) == 1;
        } catch (DuplicateKeyException outraEmAndamento) {
            throw new FalhaDoCatalogo(Motivo.IMPORTACAO_EM_ANDAMENTO);
        }
    }

    @Override
    public void solicitarCancelamento(UUID id, Instant agora) {
        MapSqlParameterSource p = new MapSqlParameterSource("id", id).addValue("agora", Timestamp.from(agora));
        jdbc.update("UPDATE produto_importacao SET status = 'CANCELADA', concluida_em = :agora, atualizado_em = :agora"
                + " WHERE id = :id AND status IN ('ENVIADA', 'ANALISADA')", p);
        jdbc.update("UPDATE produto_importacao SET cancelamento_solicitado = TRUE, atualizado_em = :agora"
                + " WHERE id = :id AND status = 'PROCESSANDO'", p);
    }

    @Override
    public Optional<Importacao> reivindicar(Instant agora, Instant leaseAte) {
        return jdbc.query(SQL_REIVINDICAR, new MapSqlParameterSource("agora", Timestamp.from(agora))
                .addValue("ate", Timestamp.from(leaseAte)), this::importacao).stream().findFirst();
    }

    @Override
    public void renovarLease(UUID id, Instant leaseAte) {
        jdbc.update("UPDATE produto_importacao SET lease_ate = :ate WHERE id = :id AND status = 'PROCESSANDO'",
                new MapSqlParameterSource("id", id).addValue("ate", Timestamp.from(leaseAte)));
    }

    @Override
    public void definirTotal(UUID id, int total) {
        jdbc.update("UPDATE produto_importacao SET total = :total WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("total", total));
    }

    @Override
    public boolean avancar(UUID id, int checkpointEsperado, int novoCheckpoint, Contadores soma, Instant agora) {
        return jdbc.update(SQL_AVANCAR, new MapSqlParameterSource("id", id)
                .addValue("esperado", checkpointEsperado).addValue("novo", novoCheckpoint)
                .addValue("processadas", soma.processadas()).addValue("criadas", soma.criadas())
                .addValue("atualizadas", soma.atualizadas()).addValue("recusadas", soma.recusadas())
                .addValue("agora", Timestamp.from(agora))) == 1;
    }

    @Override
    @Transactional(readOnly = true)
    public boolean cancelamentoSolicitado(UUID id) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT cancelamento_solicitado FROM produto_importacao WHERE id = :id",
                new MapSqlParameterSource("id", id), Boolean.class));
    }

    @Override
    @Transactional(readOnly = true)
    public List<Importacao> abertasCriadasAntesDe(Instant limite, int maximo) {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_importacao WHERE status IN ('ENVIADA', 'ANALISADA')"
                + " AND criado_em < :limite ORDER BY criado_em, id LIMIT :maximo",
                new MapSqlParameterSource("limite", Timestamp.from(limite)).addValue("maximo", maximo),
                this::importacao);
    }

    @Override
    public boolean expirar(UUID id, String erro, Instant agora) {
        return jdbc.update("UPDATE produto_importacao SET status = 'CANCELADA', erro = :erro, concluida_em = :agora,"
                + " atualizado_em = :agora WHERE id = :id AND status IN ('ENVIADA', 'ANALISADA')",
                new MapSqlParameterSource("id", id).addValue("erro", erro).addValue("agora", Timestamp.from(agora))) == 1;
    }

    @Override
    public int apagarRecusasEncerradasAntesDe(Instant limite) {
        return jdbc.update("DELETE FROM produto_importacao_recusa WHERE importacao_id IN (SELECT id FROM"
                + " produto_importacao WHERE status IN ('CONCLUIDA', 'CANCELADA', 'FALHOU')"
                + " AND concluida_em < :limite)", new MapSqlParameterSource("limite", Timestamp.from(limite)));
    }

    @Override
    public void encerrar(UUID id, StatusDaImportacao status, String erro, Instant agora) {
        jdbc.update("UPDATE produto_importacao SET status = :status, erro = :erro, concluida_em = :agora,"
                + " lease_ate = NULL, atualizado_em = :agora WHERE id = :id AND status = 'PROCESSANDO'",
                new MapSqlParameterSource("id", id).addValue("status", status.name()).addValue("erro", erro)
                        .addValue("agora", Timestamp.from(agora)));
    }

    @Override
    public int registrarRecusas(UUID id, List<Recusa> recusas) {
        int[] contagens = jdbc.getJdbcTemplate().batchUpdate(SQL_RECUSA, recusas, recusas.size(), (ps, r) -> {
            ps.setObject(1, id);
            ps.setInt(2, r.linha());
            ps.setString(3, r.motivo());
            ps.setString(4, json.escrever(r.celulas()));
        })[0];
        return Arrays.stream(contagens).map(c -> c > 0 ? 1 : 0).sum();
    }

    @Override
    @Transactional(readOnly = true)
    public List<Recusa> recusas(UUID id, int aposLinha, int limite) {
        SqlParameterSource p = new MapSqlParameterSource("id", id).addValue("apos", aposLinha)
                .addValue("limite", limite);
        return jdbc.query("SELECT linha, motivo, celulas::text AS celulas FROM produto_importacao_recusa"
                + " WHERE importacao_id = :id AND linha > :apos ORDER BY linha LIMIT :limite", p,
                (rs, n) -> new Recusa(rs.getInt("linha"), rs.getString("motivo"), json.textos(rs.getString("celulas"))));
    }

    private Importacao importacao(ResultSet rs, int linha) throws SQLException {
        String mapeamento = rs.getString("mapeamento");
        String modo = rs.getString("modo");
        return new Importacao(
                rs.getObject("id", UUID.class),
                StatusDaImportacao.valueOf(rs.getString("status")),
                FonteDaImportacao.valueOf(rs.getString("fonte")),
                rs.getString("objeto"),
                rs.getString("aba"),
                json.textos(rs.getString("cabecalho")),
                mapeamento == null ? List.of() : json.ler(mapeamento, DESTINOS),
                modo == null ? null : ModoDeImportacao.valueOf(modo),
                (Integer) rs.getObject("total"),
                rs.getInt("processadas"),
                rs.getInt("criadas"),
                rs.getInt("atualizadas"),
                rs.getInt("recusadas"),
                rs.getInt("linha_checkpoint"),
                rs.getBoolean("cancelamento_solicitado"),
                rs.getString("erro"),
                rs.getObject("criado_por", UUID.class),
                instante(rs, "criado_em"),
                instante(rs, "iniciada_em"),
                instante(rs, "concluida_em"));
    }

    static Instant instante(ResultSet rs, String coluna) throws SQLException {
        Timestamp t = rs.getTimestamp(coluna);
        return t == null ? null : t.toInstant();
    }
}
