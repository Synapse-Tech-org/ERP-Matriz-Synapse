package com.synapse.crm.atendimento.application.preferencia;

/** O usuario ja tem o maximo de conversas fixadas; fixar mais uma nao muda nada (409). */
public class LimiteDeFixadosAtingidoException extends RuntimeException {

    private final int limite;

    public LimiteDeFixadosAtingidoException(int limite) {
        super("limite de " + limite + " conversas fixadas atingido");
        this.limite = limite;
    }

    public int limite() {
        return limite;
    }
}
