package com.synapse.crm.core.domain.lead;

/** CPF digitado na ficha que nao passa na validacao. A mensagem nao repete o documento. */
public class CpfInvalidoException extends IllegalArgumentException {

    private static final long serialVersionUID = 1L;

    public CpfInvalidoException() {
        super("CPF invalido");
    }
}
