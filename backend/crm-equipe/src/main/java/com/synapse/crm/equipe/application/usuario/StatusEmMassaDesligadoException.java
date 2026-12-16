package com.synapse.crm.equipe.application.usuario;

/** A instancia nao ligou a ferramenta: para quem chama, a rota nao existe. */
public class StatusEmMassaDesligadoException extends RuntimeException {

    public StatusEmMassaDesligadoException() {
        super("A alteracao de status de todos nao esta habilitada nesta instancia.");
    }
}
