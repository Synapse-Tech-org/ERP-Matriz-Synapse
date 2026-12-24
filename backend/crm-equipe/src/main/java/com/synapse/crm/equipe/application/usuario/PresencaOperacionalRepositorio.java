package com.synapse.crm.equipe.application.usuario;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.synapse.crm.equipe.domain.usuario.PresencaOperacional.Ajuste;
import com.synapse.crm.equipe.domain.usuario.PresencaOperacional.Estado;

public interface PresencaOperacionalRepositorio {
    Situacao ler(UUID usuarioId, boolean comSetores, Instant agora);

    void gravar(UUID usuarioId, UUID autorId, Estado anterior, Ajuste novo, Instant agora, Instant validoAte);

    /** Dos usuarios informados, quem tem PAUSA ou OFFLINE vigente: os que o rodizio ignora por ajuste. */
    Map<UUID, Ajuste> bloqueiosVigentes(List<UUID> usuarios, Instant agora);

    /** Apaga o ajuste vigente e grava {@code REMOVIDO} no historico, sem validade. */
    void remover(UUID usuarioId, UUID autorId, Ajuste anterior, Instant agora);

    record Situacao(Ajuste ajuste, Instant validoAte, boolean foraDoSetor) {}
}
