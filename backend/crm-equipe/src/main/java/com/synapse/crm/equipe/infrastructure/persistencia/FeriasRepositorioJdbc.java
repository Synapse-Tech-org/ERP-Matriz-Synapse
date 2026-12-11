package com.synapse.crm.equipe.infrastructure.persistencia;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import com.synapse.crm.equipe.application.ferias.FeriasRecusadaException;
import com.synapse.crm.equipe.application.ferias.FeriasRepositorio;
import com.synapse.crm.equipe.domain.ferias.Ferias;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/** Gestao no pool geral; as leituras da distribuicao no pool do chat, dentro da transacao dela. */
@Repository
class FeriasRepositorioJdbc implements FeriasRepositorio {

    private static final String SQL_CHAVE = "SELECT valor FROM configuracao_automacao WHERE chave = ?";

    private static final String SQL_EM_FERIAS =
            "SELECT EXISTS (SELECT 1 FROM ferias_usuario f WHERE f.usuario_id = ? AND "
                    + FiltrosDeFerias.PERIODO_ATIVO + ")";

    private static final String SQL_SUBSTITUTO =
            "SELECT usuario_id, destino, substituto_id FROM substituto_em_ferias WHERE usuario_id = ?";

    private static final RowMapper<Ferias.Substituto> SUBSTITUTO = (linha, indice) -> {
        String substituto = linha.getString("substituto_id");
        return new Ferias.Substituto(
                UUID.fromString(linha.getString("usuario_id")),
                Ferias.Destino.valueOf(linha.getString("destino")),
                substituto == null ? null : UUID.fromString(substituto));
    };

    private final JdbcTemplate geral;
    private final JdbcTemplate chat;

    FeriasRepositorioJdbc(
            @Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource generalDataSource,
            @Qualifier(Pools.CHAT_DATA_SOURCE) DataSource chatDataSource) {
        this.geral = new JdbcTemplate(generalDataSource);
        this.chat = new JdbcTemplate(chatDataSource);
    }

    @Override
    public boolean habilitada() {
        return Boolean.TRUE.equals(geral.query(
                SQL_CHAVE,
                linhas -> linhas.next() && Boolean.parseBoolean(linhas.getString("valor")),
                FiltrosDeFerias.CHAVE));
    }

    @Override
    public List<Ferias.Periodo> periodos(UUID usuarioId, Instant desde) {
        return geral.query(
                "SELECT id, usuario_id, inicio, fim FROM ferias_usuario"
                        + " WHERE usuario_id = ? AND cancelado_em IS NULL AND fim > ? ORDER BY inicio",
                (linha, indice) -> new Ferias.Periodo(
                        UUID.fromString(linha.getString("id")),
                        UUID.fromString(linha.getString("usuario_id")),
                        linha.getTimestamp("inicio").toInstant(),
                        linha.getTimestamp("fim").toInstant()),
                usuarioId,
                Timestamp.from(desde));
    }

    @Override
    public Map<UUID, Instant> vigentes() {
        Map<UUID, Instant> vigentes = new LinkedHashMap<>();
        geral.query(
                "SELECT f.usuario_id, f.fim FROM ferias_usuario f WHERE " + FiltrosDeFerias.PERIODO_ATIVO,
                linha -> {
                    vigentes.put(
                            UUID.fromString(linha.getString("usuario_id")), linha.getTimestamp("fim").toInstant());
                });
        return vigentes;
    }

    @Override
    public UUID agendar(UUID usuarioId, Instant inicio, Instant fim, UUID autorId) {
        try {
            return geral.queryForObject(
                    "INSERT INTO ferias_usuario (usuario_id, inicio, fim, criado_por) VALUES (?, ?, ?, ?)"
                            + " RETURNING id",
                    UUID.class,
                    usuarioId,
                    Timestamp.from(inicio),
                    Timestamp.from(fim),
                    autorId);
        } catch (DataIntegrityViolationException erro) {
            if (String.valueOf(erro.getMessage()).contains("ex_ferias_usuario_sem_sobreposicao")) {
                throw new FeriasRecusadaException(FeriasRecusadaException.Motivo.SOBREPOSICAO);
            }
            throw erro;
        }
    }

    @Override
    public boolean cancelar(UUID usuarioId, UUID periodoId, UUID autorId, Instant agora) {
        return geral.update(
                        "UPDATE ferias_usuario SET cancelado_em = ?, cancelado_por = ?"
                                + " WHERE id = ? AND usuario_id = ? AND cancelado_em IS NULL AND fim > ?",
                        Timestamp.from(agora),
                        autorId,
                        periodoId,
                        usuarioId,
                        Timestamp.from(agora))
                == 1;
    }

    @Override
    public Optional<Ferias.Substituto> substitutoDe(UUID usuarioId) {
        return geral.query(SQL_SUBSTITUTO, SUBSTITUTO, usuarioId).stream().findFirst();
    }

    @Override
    public void definirSubstituto(UUID usuarioId, Ferias.Substituto substituto, UUID autorId, Instant agora) {
        String destino = substituto == null ? "NENHUM" : substituto.destino().name();
        UUID substitutoId = substituto == null ? null : substituto.substitutoId();
        if (substituto == null) {
            geral.update("DELETE FROM substituto_em_ferias WHERE usuario_id = ?", usuarioId);
        } else {
            geral.update(
                    "INSERT INTO substituto_em_ferias (usuario_id, destino, substituto_id, atualizado_por,"
                            + " atualizado_em) VALUES (?, ?, ?, ?, ?) ON CONFLICT (usuario_id) DO UPDATE SET"
                            + " destino = EXCLUDED.destino, substituto_id = EXCLUDED.substituto_id,"
                            + " atualizado_por = EXCLUDED.atualizado_por, atualizado_em = EXCLUDED.atualizado_em",
                    usuarioId,
                    destino,
                    substitutoId,
                    autorId,
                    Timestamp.from(agora));
        }
        geral.update(
                "INSERT INTO substituto_em_ferias_historico (usuario_id, destino, substituto_id, autor_id,"
                        + " registrado_em) VALUES (?, ?, ?, ?, ?)",
                usuarioId,
                destino,
                substitutoId,
                autorId,
                Timestamp.from(agora));
    }

    @Override
    public boolean emFeriasNaDistribuicao(UUID usuarioId) {
        return Boolean.TRUE.equals(chat.queryForObject(SQL_EM_FERIAS, Boolean.class, usuarioId));
    }

    @Override
    public Optional<Ferias.Substituto> substitutoNaDistribuicao(UUID usuarioId) {
        return chat.query(SQL_SUBSTITUTO, SUBSTITUTO, usuarioId).stream().findFirst();
    }
}
