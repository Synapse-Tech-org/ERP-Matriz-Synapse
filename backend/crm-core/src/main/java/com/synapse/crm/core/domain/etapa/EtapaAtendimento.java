package com.synapse.crm.core.domain.etapa;

import java.util.Objects;
import java.util.UUID;

/**
 * Etapa do funil de atendimento.
 *
 * <p>E tabela de configuracao, nao enum: a operacao muda o funil sem deploy, e cada filho da Base
 * PAI tem o seu. Transformar isso em enum no codigo seria hardcode de regra de negocio do cliente.
 *
 * <p>{@code ordem} e a posicao no Kanban e tem indice unico no banco: duas etapas na mesma posicao
 * deixariam a tela nao-determinista.
 *
 * <p>{@code descricao} e o "Quando usar esta etapa" (E237): texto que a Automacao le para
 * classificar o lead. Opcional; sem espacos nas pontas; texto vazio vira {@code null}, o unico
 * "vazio" que o banco aceita.
 */
public record EtapaAtendimento(
        UUID id, String nome, short ordem, String corVisual, ResultadoEtapa resultado, String descricao) {

    /** Limite em caracteres, o mesmo do {@code CHECK} da V136 e do contador da tela. */
    public static final int DESCRICAO_MAXIMO = 1000;

    public EtapaAtendimento {
        Objects.requireNonNull(id, "id da etapa e obrigatorio");
        Objects.requireNonNull(nome, "nome da etapa e obrigatorio");
        Objects.requireNonNull(resultado, "resultado da etapa e obrigatorio");
        if (nome.isBlank()) {
            throw new IllegalArgumentException("nome da etapa nao pode ser vazio");
        }
        if (ordem < 1) {
            throw new IllegalArgumentException("ordem da etapa comeca em 1");
        }
        descricao = normalizarDescricao(descricao);
    }

    /** Etapa sem descricao — o estado de toda etapa anterior a V136. */
    public EtapaAtendimento(UUID id, String nome, short ordem, String corVisual, ResultadoEtapa resultado) {
        this(id, nome, ordem, corVisual, resultado, null);
    }

    public static EtapaAtendimento nova(
            String nome, short ordem, String corVisual, ResultadoEtapa resultado, String descricao) {
        return new EtapaAtendimento(UUID.randomUUID(), nome, ordem, corVisual, resultado, descricao);
    }

    /**
     * Copia com os campos editados. {@code null} em {@code novoResultado} ou {@code novaDescricao}
     * preserva o valor atual, para um cliente que nao conhece o campo nao apaga-lo; para limpar a
     * descricao, envie texto vazio.
     */
    public EtapaAtendimento com(
            String nome, short ordem, String corVisual, ResultadoEtapa novoResultado, String novaDescricao) {
        return new EtapaAtendimento(
                id,
                nome,
                ordem,
                corVisual,
                novoResultado == null ? resultado : novoResultado,
                novaDescricao == null ? descricao : novaDescricao);
    }

    private static String normalizarDescricao(String descricao) {
        if (descricao == null) {
            return null;
        }
        String limpa = descricao.strip();
        if (limpa.isEmpty()) {
            return null;
        }
        if (limpa.length() > DESCRICAO_MAXIMO) {
            throw new DescricaoDeEtapaInvalidaException(
                    "descricao da etapa tem " + limpa.length() + " caracteres; o maximo e " + DESCRICAO_MAXIMO);
        }
        return limpa;
    }
}
