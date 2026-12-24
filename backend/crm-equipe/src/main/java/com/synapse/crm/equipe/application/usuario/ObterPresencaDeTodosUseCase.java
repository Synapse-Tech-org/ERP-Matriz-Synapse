package com.synapse.crm.equipe.application.usuario;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** O que o administrador ve antes de alterar todos: quantos serao alcancados e se a presenca automatica age. */
@Service
public class ObterPresencaDeTodosUseCase {

    private final FlagDoStatusEmMassa flag;
    private final EquipeRepositorio equipe;
    private final ConfiguracaoDePresencaAutomatica automatica;

    public ObterPresencaDeTodosUseCase(
            FlagDoStatusEmMassa flag, EquipeRepositorio equipe, ConfiguracaoDePresencaAutomatica automatica) {
        this.flag = flag;
        this.equipe = equipe;
        this.automatica = automatica;
    }

    @PreAuthorize("hasRole('ADMINISTRADOR')")
    @Transactional(readOnly = true)
    public Resumo executar() {
        flag.exigir();
        return new Resumo(equipe.contarPresencaDosAtivosOperacionais(), automatica.habilitada());
    }

    public record Resumo(ContagemDePresenca contagem, boolean presencaAutomatica) {}
}
