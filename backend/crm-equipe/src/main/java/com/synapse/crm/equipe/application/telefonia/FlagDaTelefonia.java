package com.synapse.crm.equipe.application.telefonia;

import org.springframework.stereotype.Component;

import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia.Motivo;
import com.synapse.crm.sharedkernel.permissao.ConsultaDeFuncionalidades;

/**
 * A telefonia so existe nas instancias que ligaram a feature flag {@value #CHAVE}. Desligada, as rotas de
 * gestao de ramal respondem 404 (como antes de existirem) e {@code telefonia.ligar} nunca e concedida.
 */
@Component
public class FlagDaTelefonia {

    public static final String CHAVE = "telefonia";

    private final ConsultaDeFuncionalidades funcionalidades;

    public FlagDaTelefonia(ConsultaDeFuncionalidades funcionalidades) {
        this.funcionalidades = funcionalidades;
    }

    public void exigir() {
        if (!funcionalidades.habilitadas().contains(CHAVE)) {
            throw new FalhaDaTelefonia(Motivo.TELEFONIA_DESLIGADA);
        }
    }
}
