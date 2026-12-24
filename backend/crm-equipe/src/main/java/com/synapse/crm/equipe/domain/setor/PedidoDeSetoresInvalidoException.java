package com.synapse.crm.equipe.domain.setor;

/** A lista de setores do pedido tem elemento nulo ou setor repetido. */
public class PedidoDeSetoresInvalidoException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public PedidoDeSetoresInvalidoException(String mensagem) {
        super(mensagem);
    }
}
