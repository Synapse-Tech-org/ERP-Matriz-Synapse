package com.synapse.crm.core.application.campocustomizado;

import java.util.List;

import com.synapse.crm.core.domain.campocustomizado.CampoCadastrado;

/** Porta da gestao do catalogo: enxerga tambem os desativados e nao tem como apagar. */
public interface GestaoDeCamposRepositorio {

    /** Todos os campos, na ordem de exibicao. */
    List<CampoCadastrado> listar();

    /** Insere ou substitui pela chave. */
    void salvar(CampoCadastrado campo);
}
