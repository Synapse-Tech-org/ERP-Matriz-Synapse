package com.synapse.crm.equipe.domain.telefonia;

import java.util.Objects;
import java.util.UUID;

/** Um usuario e o ramal dele na central. {@code ramal} e copia de leitura do numero exibido. */
public record VinculoDeRamal(UUID usuarioId, UUID extensionUuid, String ramal) {

    public VinculoDeRamal {
        Objects.requireNonNull(usuarioId, "usuarioId");
        Objects.requireNonNull(extensionUuid, "extensionUuid");
        if (ramal == null || ramal.isBlank()) {
            throw new IllegalArgumentException("ramal vazio");
        }
    }
}
