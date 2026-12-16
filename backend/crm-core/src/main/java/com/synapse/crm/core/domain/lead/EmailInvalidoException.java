package com.synapse.crm.core.domain.lead;

/** E-mail digitado na ficha fora do formato. A mensagem nao repete o endereco. */
public class EmailInvalidoException extends IllegalArgumentException {

    private static final long serialVersionUID = 1L;

    public EmailInvalidoException() {
        super("E-mail invalido");
    }
}
