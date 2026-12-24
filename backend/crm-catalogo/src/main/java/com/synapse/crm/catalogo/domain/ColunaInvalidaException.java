package com.synapse.crm.catalogo.domain;

/**
 * Definicao de coluna fora das regras do catalogo (chave, rotulo, opcoes, largura). A mensagem e tecnica e
 * nunca vai para a tela: a camada de aplicacao traduz para {@code ENTRADA_INVALIDA}.
 */
public class ColunaInvalidaException extends IllegalArgumentException {

    private static final long serialVersionUID = 1L;

    public ColunaInvalidaException(String mensagem) {
        super(mensagem);
    }
}
