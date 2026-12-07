package com.synapse.crm.equipe.application.permissao;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.equipe.domain.permissao.Capacidade;
import com.synapse.crm.equipe.domain.permissao.ConfiguracaoDePermissoes;
import com.synapse.crm.equipe.domain.permissao.PoliticaDePermissoes;
import com.synapse.crm.sharedkernel.identidade.PapelUsuario;

/**
 * Efetivas do autenticado, em lote — a tela consulta uma vez e decide todos os botoes a partir
 * daqui, sem uma chamada por botao. A decisao de verdade continua no backend, em cada caso de uso.
 */
@Service
public class ObterMinhasPermissoesUseCase {

    private final AtorDePermissoes atores;

    public ObterMinhasPermissoesUseCase(AtorDePermissoes atores) {
        this.atores = atores;
    }

    @PreAuthorize("isAuthenticated()")
    public Visoes.Minhas executar() {
        var instantaneo = atores.instantaneoAtual();
        var ator = instantaneo.ator();
        var flags = instantaneo.flags();
        boolean acessaGestao = PoliticaDePermissoes.perfilFixo(ator.papel())
                || (ator.papel() == PapelUsuario.SUBGESTOR && ator.efetivas().permite(Capacidade.EQUIPE_VER));
        boolean editaExcecoes = FuncionalidadeDeExcecoes.habilitada(flags)
                && ator.efetivas().permite(Capacidade.EQUIPE_EXCECOES_ATENDENTES);
        return new Visoes.Minhas(ator.id(), ator.papel(), instantaneo.revisao(),
                MontadorDeVisoes.capacidades(ator.papel(), ConfiguracaoDePermissoes.vazia(),
                        ConfiguracaoDePermissoes.vazia(), ator.efetivas(), flags, null, false),
                acessaGestao, ListarPerfisDePermissaoUseCase.editaPerfis(ator), editaExcecoes);
    }
}
