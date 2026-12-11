package com.synapse.crm.equipe.application.ferias;

import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.equipe.domain.ferias.Ferias;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/** O que a transferencia direta da Automacao faz quando o destino pedido esta de ferias. */
@Service
public class ConsultaDeFeriasNaDistribuicao {

    private final FeriasRepositorio ferias;

    public ConsultaDeFeriasNaDistribuicao(FeriasRepositorio ferias) {
        this.ferias = ferias;
    }

    @PreAuthorize("hasRole('SERVICO')")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER, readOnly = true)
    public Ferias.Decisao decisaoPara(UUID usuarioId) {
        if (!ferias.habilitada() || !ferias.emFeriasNaDistribuicao(usuarioId)) {
            return Ferias.Decisao.SEM_FERIAS;
        }
        return ferias.substitutoNaDistribuicao(usuarioId)
                .map(this::seguir)
                .orElse(Ferias.Decisao.DE_FERIAS_SEM_SUBSTITUTO);
    }

    /** Substituto que tambem esta de ferias nao entra: segue como rodizio. */
    private Ferias.Decisao seguir(Ferias.Substituto substituto) {
        if (substituto.destino() == Ferias.Destino.RODIZIO
                || ferias.emFeriasNaDistribuicao(substituto.substitutoId())) {
            return Ferias.Decisao.PARA_RODIZIO;
        }
        return Ferias.Decisao.paraSubstituto(substituto.substitutoId());
    }
}
