package com.synapse.crm.equipe.application.ferias;

/** Recusa de uma operacao de ferias; o {@code motivo} vai no corpo do erro. */
public class FeriasRecusadaException extends RuntimeException {

    public enum Motivo {
        FUNCIONALIDADE_DESABILITADA("ferias e substituicao nao estao habilitadas nesta instancia"),
        PERIODO_INVALIDO("a data final deve ser igual ou posterior a inicial e nao pode estar no passado"),
        SOBREPOSICAO("ja existe um periodo de ferias que cruza com este"),
        SUBSTITUTO_INVALIDO("o substituto deve ser outro integrante ativo que receba atendimentos");

        private final String mensagem;

        Motivo(String mensagem) {
            this.mensagem = mensagem;
        }
    }

    private final Motivo motivo;

    public FeriasRecusadaException(Motivo motivo) {
        super(motivo.mensagem);
        this.motivo = motivo;
    }

    public Motivo motivo() {
        return motivo;
    }
}
