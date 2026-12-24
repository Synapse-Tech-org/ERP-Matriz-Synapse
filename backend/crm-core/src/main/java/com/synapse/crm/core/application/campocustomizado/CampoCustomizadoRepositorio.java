package com.synapse.crm.core.application.campocustomizado;

import java.util.List;
import java.util.Optional;

import com.synapse.crm.core.domain.campocustomizado.CampoCustomizado;

/**
 * Porta de leitura do catalogo em uso: so enxerga campo ativo. Ficha, validacao de escrita, filtro
 * e exportacao passam por aqui, entao um campo desativado some de todos de uma vez. A gestao usa
 * {@link GestaoDeCamposRepositorio}.
 */
public interface CampoCustomizadoRepositorio {

    /** Campos ativos, na ordem de exibicao. */
    List<CampoCustomizado> listarTodos();

    /** Um campo ativo por chave — usado pela validacao de escrita e pelo filtro modular dinamico. */
    Optional<CampoCustomizado> porChave(String chave);
}
