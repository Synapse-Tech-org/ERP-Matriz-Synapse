package com.synapse.crm.core.application.campocustomizado;

import java.util.List;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Todos os campos, inclusive os desativados, para a tela de gestao. */
@Service
public class ListarCamposParaGestaoUseCase {

    private final GestaoDeCamposRepositorio campos;
    private final AniversarioAutomatico aniversario;

    public ListarCamposParaGestaoUseCase(GestaoDeCamposRepositorio campos, AniversarioAutomatico aniversario) {
        this.campos = campos;
        this.aniversario = aniversario;
    }

    @PreAuthorize(PermissoesDeGestaoDeCampos.VER)
    @Transactional(readOnly = true)
    public List<CampoNaGestao> executar() {
        boolean habilitado = aniversario.habilitado();
        return campos.listar().stream()
                .map(campo -> CampoNaGestao.de(campo, habilitado))
                .toList();
    }
}
