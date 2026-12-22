package com.synapse.crm.catalogo.application.massa;

import com.synapse.crm.catalogo.application.produto.TipoDeEvento;

/** {@code produto_acao_em_massa.acao} e o evento que cada produto afetado ganha. */
public enum AcaoEmMassa {
    ATIVAR(TipoDeEvento.ATIVADO),
    DESATIVAR(TipoDeEvento.DESATIVADO),
    EXCLUIR(TipoDeEvento.EXCLUIDO);

    private final TipoDeEvento evento;

    AcaoEmMassa(TipoDeEvento evento) {
        this.evento = evento;
    }

    public TipoDeEvento evento() {
        return evento;
    }
}
