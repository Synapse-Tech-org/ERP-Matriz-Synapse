package com.synapse.crm.equipe.domain.telefonia;

import java.util.Objects;
import java.util.UUID;

/**
 * Ramal como a central telefonica o descreve. So os campos que a tela de vinculo usa: nenhum campo de
 * credencial entra aqui.
 */
public record RamalDaCentral(UUID extensionUuid, String ramal, String nome, boolean habilitado, boolean suspenso) {

    public RamalDaCentral {
        Objects.requireNonNull(extensionUuid, "extensionUuid");
        if (ramal == null || ramal.isBlank()) {
            throw new IllegalArgumentException("ramal vazio");
        }
        nome = nome == null ? "" : nome;
    }

    /** So ramal habilitado e nao suspenso pode ser vinculado a um usuario. */
    public boolean disponivel() {
        return habilitado && !suspenso;
    }
}
