package com.synapse.crm.catalogo.application.massa;

import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.massa.AcaoAgendada.ProgressoDaAcaoEmMassa;

/** {@code GET /produtos/acoes/{id}}: progresso da acao agendada. */
@Service
public class ConsultarAcaoEmMassaUseCase {

    private final AcaoEmMassaRepositorio acoes;

    public ConsultarAcaoEmMassaUseCase(AcaoEmMassaRepositorio acoes) {
        this.acoes = acoes;
    }

    @PreAuthorize(AcessoAoCatalogo.LER)
    @Transactional(readOnly = true)
    public ProgressoDaAcaoEmMassa executar(UUID id) {
        return acoes.buscar(id).map(AcaoAgendada::progresso)
                .orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
    }
}
