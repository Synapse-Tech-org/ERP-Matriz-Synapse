package com.synapse.crm.equipe.application.telefonia;

import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import com.synapse.crm.equipe.domain.telefonia.VinculoDeRamal;

/** Vinculo usuario -> ramal ({@code ramal_do_usuario}). Nunca guarda credencial. */
public interface RamalDoUsuarioRepositorio {

    Optional<VinculoDeRamal> doUsuario(UUID usuarioId);

    /** extension_uuid -> usuario dono, para a tela mostrar quem ja usa cada ramal. */
    Map<UUID, UUID> donosPorRamal();

    /**
     * Grava ou troca o ramal do usuario. Lanca {@link FalhaDaTelefonia} com
     * {@code RAMAL_JA_VINCULADO} se o ramal ja pertence a outro usuario.
     */
    void vincular(VinculoDeRamal vinculo, UUID atualizadoPor);

    /** {@code true} se havia vinculo. */
    boolean desvincular(UUID usuarioId);
}
