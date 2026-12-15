package com.synapse.crm.equipe.domain.disponibilidade;

import java.util.UUID;

/**
 * Um item da lista que a Automacao mostra ao cliente ({@code GET /internal/v1/atendentes/disponiveis}).
 *
 * @param disponivel {@code true} quando o atendente esta no rodizio agora; {@code false} quando e elegivel (ativo,
 *     ligado para a IA, fora de ferias) mas nao esta online, ou esta com a presenca bloqueada pela gestao
 */
public record AtendenteDaLista(UUID usuarioId, String nome, String email, boolean disponivel) {

    public static AtendenteDaLista disponivel(AtendenteDisponivelParaIa atendente) {
        return new AtendenteDaLista(atendente.usuarioId(), atendente.nome(), atendente.email(), true);
    }

    public static AtendenteDaLista indisponivel(AtendenteDisponivelParaIa atendente) {
        return new AtendenteDaLista(atendente.usuarioId(), atendente.nome(), atendente.email(), false);
    }
}
