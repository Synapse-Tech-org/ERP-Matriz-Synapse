package com.synapse.crm.core.domain.etapa;

/**
 * Descricao da etapa fora da regra (E237): mais de {@link EtapaAtendimento#DESCRICAO_MAXIMO}
 * caracteres depois de remover os espacos das pontas. Vira 400 no {@code EtapaController}.
 */
public class DescricaoDeEtapaInvalidaException extends IllegalArgumentException {

    public DescricaoDeEtapaInvalidaException(String mensagem) {
        super(mensagem);
    }
}
