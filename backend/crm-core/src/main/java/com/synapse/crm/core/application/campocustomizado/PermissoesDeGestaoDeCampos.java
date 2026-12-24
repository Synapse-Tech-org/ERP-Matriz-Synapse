package com.synapse.crm.core.application.campocustomizado;

/** A mesma regra que ja governa Configuracoes gerais, onde a tela mora. */
final class PermissoesDeGestaoDeCampos {

    static final String VER =
            "hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.ver')";
    static final String EDITAR =
            "hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.editar_parametros')";

    private PermissoesDeGestaoDeCampos() {}
}
