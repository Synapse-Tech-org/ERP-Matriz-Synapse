package com.synapse.crm.catalogo.domain;

import java.util.Objects;

/**
 * Um valor recusado, com o motivo em codigo estavel. Vai para a API como
 * {@code "erros":[{"campo":"preco","motivo":"NUMERO_INVALIDO"}]} (422 {@code VALORES_INVALIDOS}) e para a
 * previa/recusas da importacao. Nunca carrega o valor recusado: ele pode ser conteudo de celula.
 *
 * @param campo chave da coluna; {@value #CAMPO_VALORES} quando o problema e o conjunto
 */
public record ErroDeCampo(String campo, Motivo motivo) {

    public static final String CAMPO_VALORES = "valores";

    public enum Motivo {
        /** Coluna obrigatoria sem valor. */
        OBRIGATORIO,
        /** Chave que nao e coluna ativa de {@code valores} (inclui {@code nome}/{@code codigo}). */
        COLUNA_INEXISTENTE,
        /** TEXTO acima de 500 ou TEXTO_LONGO acima de 5.000 caracteres. */
        TEXTO_GRANDE_DEMAIS,
        /** Lista ou objeto onde se esperava texto. */
        TEXTO_INVALIDO,
        /** NUMERO ou MOEDA que nao e numero. */
        NUMERO_INVALIDO,
        /** NUMERO com 15 digitos inteiros ou mais (perderia precisao no navegador). */
        NUMERO_FORA_DA_FAIXA,
        /** MOEDA negativa ou acima de 999.999.999,99. */
        MOEDA_FORA_DA_FAIXA,
        SIM_NAO_INVALIDO,
        /** LISTA com valor fora das opcoes. */
        OPCAO_INVALIDA,
        /** URL que nao e http(s), sem host, com espaco ou acima de 2.000 caracteres. */
        URL_INVALIDA,
        /** O conjunto passa de 64 KB. */
        VALORES_GRANDES_DEMAIS
    }

    public ErroDeCampo {
        Objects.requireNonNull(campo, "campo");
        Objects.requireNonNull(motivo, "motivo");
    }
}
