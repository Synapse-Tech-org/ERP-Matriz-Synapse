package com.synapse.crm.app.fidelizacao;

import org.springframework.stereotype.Component;

import com.synapse.crm.automacaoconfig.application.ConfiguracaoAutomacaoRepositorio;
import com.synapse.crm.core.application.campocustomizado.AniversarioAutomatico;

/** Liga a gestao de campos (crm-core) a chave de fidelizacao, que mora na configuracao da automacao. */
@Component
class AniversarioAutomaticoPelaConfiguracao implements AniversarioAutomatico {

    private final ConfiguracaoAutomacaoRepositorio configuracoes;

    AniversarioAutomaticoPelaConfiguracao(ConfiguracaoAutomacaoRepositorio configuracoes) {
        this.configuracoes = configuracoes;
    }

    @Override
    public boolean habilitado() {
        return configuracoes.porChave("fidelizacao.aniversario.habilitado")
                .map(configuracao -> Boolean.parseBoolean(configuracao.valor()))
                .orElse(false);
    }
}
