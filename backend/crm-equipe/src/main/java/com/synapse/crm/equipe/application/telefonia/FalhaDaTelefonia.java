package com.synapse.crm.equipe.application.telefonia;

/**
 * Toda falha da telefonia atravessa as camadas so com o motivo sanitizado. Nunca carrega corpo HTTP, URL,
 * header, token nem senha, e nao encadeia a causa original (que poderia carregar qualquer um deles).
 */
public class FalhaDaTelefonia extends RuntimeException {

    private static final long serialVersionUID = 1L;

    public enum Motivo {
        /** Flag {@code telefonia} desligada: o recurso nao existe nesta instancia. */
        TELEFONIA_DESLIGADA,
        /** Variaveis TELEFONIA_* ausentes ou invalidas. O boot nunca cai por isso. */
        TELEFONIA_NAO_CONFIGURADA,
        /** O usuario autenticado nao tem ramal vinculado. */
        SEM_RAMAL,
        RAMAL_NAO_ENCONTRADO_NA_CENTRAL,
        /** Ramal desabilitado ou suspenso na central. */
        RAMAL_INDISPONIVEL,
        RAMAL_JA_VINCULADO,
        /** 401/403 da central, ou dominio inexistente: o token ou o domain_uuid configurado esta errado. */
        CENTRAL_RECUSOU_ACESSO,
        /** 5xx, 429, timeout, rede ou circuito aberto. */
        CENTRAL_INDISPONIVEL,
        RESPOSTA_INVALIDA_DA_CENTRAL,
        LIMITE_DE_REQUISICOES
    }

    private final Motivo motivo;

    public FalhaDaTelefonia(Motivo motivo) {
        super(motivo.name(), null, false, false);
        this.motivo = motivo;
    }

    public Motivo motivo() {
        return motivo;
    }
}
