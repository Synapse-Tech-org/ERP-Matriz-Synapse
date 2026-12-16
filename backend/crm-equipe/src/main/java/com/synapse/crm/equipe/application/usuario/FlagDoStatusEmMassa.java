package com.synapse.crm.equipe.application.usuario;

import org.springframework.stereotype.Component;

import com.synapse.crm.sharedkernel.permissao.ConsultaDeFuncionalidades;

/**
 * Alterar o status de todos e ferramenta de homologacao (E254): so existe onde a feature flag {@value #CHAVE}
 * foi ligada. Desligada, as rotas respondem 404.
 */
@Component
public class FlagDoStatusEmMassa {

    public static final String CHAVE = "gestao.status_em_massa";

    private final ConsultaDeFuncionalidades funcionalidades;

    public FlagDoStatusEmMassa(ConsultaDeFuncionalidades funcionalidades) {
        this.funcionalidades = funcionalidades;
    }

    public void exigir() {
        if (!funcionalidades.habilitadas().contains(CHAVE)) {
            throw new StatusEmMassaDesligadoException();
        }
    }
}
