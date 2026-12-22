package com.synapse.crm.catalogo.application.massa;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FlagDoCatalogo;

/**
 * Uma rodada do job de acoes em massa: reivindica a acao mais antiga (lease, {@code SKIP LOCKED}) e processa
 * um lote. Rodadas curtas: o agendador volta em seguida, e um no que morrer no meio deixa o lease vencer para
 * outro retomar do cursor. Flag desligada → nao faz nada.
 */
@Service
public class ProcessarAcoesEmMassaUseCase {

    private final LotesDaAcaoEmMassa lotes;
    private final FlagDoCatalogo flag;

    ProcessarAcoesEmMassaUseCase(LotesDaAcaoEmMassa lotes, FlagDoCatalogo flag) {
        this.lotes = lotes;
        this.flag = flag;
    }

    /** @return produtos lidos nesta rodada (0 = nada a fazer) */
    @PreAuthorize(AcessoAoCatalogo.SERVICO)
    public int executar() {
        if (!flag.ligada()) {
            return 0;
        }
        return lotes.reivindicar().map(lotes::processar).orElse(0);
    }
}
