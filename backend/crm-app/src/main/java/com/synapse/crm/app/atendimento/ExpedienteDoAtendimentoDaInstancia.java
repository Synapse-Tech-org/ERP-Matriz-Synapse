package com.synapse.crm.app.atendimento;

import java.time.Clock;

import org.springframework.stereotype.Component;

import com.synapse.crm.app.saude.application.HorarioComercialDoCliente;
import com.synapse.crm.atendimento.application.ExpedienteDoAtendimento;

/** "Dentro do expediente" é a mesma janela do aviso ao cliente: janela padrão, janela do dia e "fechado". */
@Component
class ExpedienteDoAtendimentoDaInstancia implements ExpedienteDoAtendimento {

    private final HorarioComercialDoCliente horario;
    private final Clock relogio;

    ExpedienteDoAtendimentoDaInstancia(HorarioComercialDoCliente horario, Clock relogio) {
        this.horario = horario;
        this.relogio = relogio;
    }

    @Override
    public boolean dentroDoExpedienteAgora() {
        return horario.permiteAvisarCliente(relogio.instant());
    }
}
