package com.synapse.crm.equipe.domain.setor;

import java.util.List;
import java.util.UUID;

/**
 * Conjunto de setores de um usuário depois de uma atribuição (E255): zero, um ou vários.
 *
 * <p>{@code setorIds} vem ordenado pelo nome do setor. {@link #setorId()} é o campo singular antigo
 * ({@code PUT /usuarios/{id}/setor}), <b>obsoleto</b>: o primeiro da lista, ou nulo sem setor.
 */
public record SetoresDoUsuario(UUID usuarioId, List<UUID> setorIds) {

    public SetoresDoUsuario {
        setorIds = List.copyOf(setorIds);
    }

    /** Obsoleto: mantido só para quem ainda lê um setor por usuário. */
    public UUID setorId() {
        return setorIds.isEmpty() ? null : setorIds.get(0);
    }
}
