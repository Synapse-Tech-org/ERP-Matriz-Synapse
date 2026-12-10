package com.synapse.crm.atendimento.application.preferencia;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Marcas pessoais do card (E244): nao lida, fixado no topo e silenciado. Tudo e do usuario autenticado; a RLS de
 * {@code atendimento_preferencia_usuario} so deixa ler e gravar as proprias linhas, e so gravar em atendimento que o
 * usuario alcanca. As escritas sao idempotentes.
 */
public interface PreferenciaDoAtendimentoRepositorio {

    void definirNaoLida(UUID atendimentoId, UUID usuarioId, boolean marcada, Instant quando);

    void definirSilenciado(UUID atendimentoId, UUID usuarioId, boolean silenciado, Instant quando);

    /**
     * Fixa o atendimento, serializado por usuario. Ja fixado continua como estava (mesmo {@code fixado_em}).
     *
     * @return {@code false} se o usuario ja tem {@code limite} fixados visiveis e este nao e um deles; nada muda.
     */
    boolean fixar(UUID atendimentoId, UUID usuarioId, Instant quando, int limite);

    void desafixar(UUID atendimentoId, UUID usuarioId, Instant quando);

    /** Atendimentos visiveis que o usuario silenciou; alimenta o filtro de som/aviso do cliente. */
    List<UUID> silenciados(UUID usuarioId);
}
