package com.synapse.crm.atendimento.application.filahumano;

/** A chave {@code ia.distribuicao.fila_aguardando_humano} esta desligada: nada e gravado nem lido. */
public class FilaAguardandoAtendenteDesabilitadaException extends RuntimeException {

    public FilaAguardandoAtendenteDesabilitadaException() {
        super("a fila de espera por atendente nao esta habilitada nesta instancia");
    }
}
