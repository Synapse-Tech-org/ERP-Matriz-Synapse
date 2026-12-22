package com.synapse.crm.catalogo.application.produto;

/** {@code produto_evento.tipo}: o que aconteceu com o produto. */
public enum TipoDeEvento {
    CRIADO,
    ALTERADO,
    ATIVADO,
    DESATIVADO,
    EXCLUIDO,
    RESTAURADO,
    FOTO;

    public static TipoDeEvento daAtivacao(boolean ativo) {
        return ativo ? ATIVADO : DESATIVADO;
    }
}
