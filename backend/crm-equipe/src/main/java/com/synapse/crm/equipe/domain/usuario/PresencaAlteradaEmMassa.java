package com.synapse.crm.equipe.domain.usuario;

import java.util.List;
import java.util.UUID;

/**
 * O administrador mudou a presenca de varios usuarios (E254). Cada um precisa saber do proprio estado, como quando
 * o sistema o muda; o painel e a fila reagem ao {@link PresencaDoUsuarioAlterada} de cada um.
 */
public record PresencaAlteradaEmMassa(StatusPresenca novo, List<UUID> usuarios) {

    public PresencaAlteradaEmMassa {
        usuarios = List.copyOf(usuarios);
    }
}
