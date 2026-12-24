package com.synapse.crm.core.domain.campocustomizado;

/** Regra de gestao de campo recusada. O motivo vira o {@code codigo} do erro HTTP. */
public class CampoCustomizadoRecusadoException extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public enum Motivo {
        CAMPO_INVALIDO,
        CAMPO_NAO_ENCONTRADO,
        CAMPO_JA_EXISTE,
        CAMPO_DESATIVADO_JA_EXISTE,
        TIPO_RESERVADO,
        TIPO_COM_DADOS,
        ANIVERSARIO_LIGADO,
        ORDEM_DESATUALIZADA
    }

    private final Motivo motivo;

    public CampoCustomizadoRecusadoException(Motivo motivo, String mensagem) {
        super(mensagem);
        this.motivo = motivo;
    }

    public Motivo motivo() {
        return motivo;
    }
}
