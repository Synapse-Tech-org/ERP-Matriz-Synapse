package com.synapse.crm.atendimento.infrastructure.tempo_real;

import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import com.synapse.crm.equipe.domain.usuario.PresencaAlteradaEmMassa;

/** Depois do commit, avisa cada usuario alterado em massa, pelo mesmo aviso usado quando o sistema muda a presenca. */
@Component
class RelayDePresencaEmMassa {

    private static final Logger log = LoggerFactory.getLogger(RelayDePresencaEmMassa.class);

    private final PublicadorDeAvisoDePresenca avisos;

    RelayDePresencaEmMassa(PublicadorDeAvisoDePresenca avisos) {
        this.avisos = avisos;
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void aoAlterar(PresencaAlteradaEmMassa evento) {
        try {
            for (UUID id : evento.usuarios()) {
                avisos.presencaAlterada(id, evento.novo());
            }
        } catch (RuntimeException erro) {
            // A alteracao ja foi gravada; sem o aviso, o rodape se corrige ao recarregar.
            log.warn("Aviso de presenca em massa nao entregue: tipoErro={}", erro.getClass().getSimpleName());
        }
    }
}
