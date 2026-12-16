package com.synapse.crm.equipe.domain.usuario;

/**
 * Quem mudou a presenca: o proprio usuario (clique), o sistema (conexao, desconexao, desativacao) ou o
 * administrador alterando todos de uma vez (E254), caso em que o historico guarda tambem o autor.
 */
public enum OrigemDaPresenca {
    MANUAL,
    SISTEMA,
    ADM_MASSA
}
