package com.synapse.crm.equipe.infrastructure.persistencia;

import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia;
import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia.Motivo;
import com.synapse.crm.equipe.application.telefonia.RamalDoUsuarioRepositorio;
import com.synapse.crm.equipe.domain.telefonia.VinculoDeRamal;

/** Vinculo usuario -> ramal no pool geral (V138). Tabela de equipe, sem RLS, como {@code usuario_setor}. */
@Repository
class RamalDoUsuarioRepositorioJdbc implements RamalDoUsuarioRepositorio {

    private final JdbcTemplate jdbc;

    RamalDoUsuarioRepositorioJdbc(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Optional<VinculoDeRamal> doUsuario(UUID usuarioId) {
        return jdbc.query(
                        "SELECT usuario_id, extension_uuid, ramal FROM ramal_do_usuario WHERE usuario_id = ?",
                        (linha, i) -> new VinculoDeRamal(
                                linha.getObject("usuario_id", UUID.class),
                                linha.getObject("extension_uuid", UUID.class),
                                linha.getString("ramal")),
                        usuarioId)
                .stream()
                .findFirst();
    }

    @Override
    public Map<UUID, UUID> donosPorRamal() {
        Map<UUID, UUID> donos = new HashMap<>();
        jdbc.query("SELECT extension_uuid, usuario_id FROM ramal_do_usuario", linha -> {
            donos.put(linha.getObject("extension_uuid", UUID.class), linha.getObject("usuario_id", UUID.class));
        });
        return Map.copyOf(donos);
    }

    @Override
    public void vincular(VinculoDeRamal vinculo, UUID atualizadoPor) {
        try {
            jdbc.update(
                    """
                    INSERT INTO ramal_do_usuario (usuario_id, extension_uuid, ramal, atualizado_em, atualizado_por)
                    VALUES (?, ?, ?, now(), ?)
                    ON CONFLICT (usuario_id) DO UPDATE
                       SET extension_uuid = EXCLUDED.extension_uuid,
                           ramal = EXCLUDED.ramal,
                           atualizado_em = now(),
                           atualizado_por = EXCLUDED.atualizado_por
                    """,
                    vinculo.usuarioId(), vinculo.extensionUuid(), vinculo.ramal(), atualizadoPor);
        } catch (DuplicateKeyException ramalDeOutroUsuario) {
            throw new FalhaDaTelefonia(Motivo.RAMAL_JA_VINCULADO);
        }
    }

    @Override
    public boolean desvincular(UUID usuarioId) {
        return jdbc.update("DELETE FROM ramal_do_usuario WHERE usuario_id = ?", usuarioId) > 0;
    }
}
