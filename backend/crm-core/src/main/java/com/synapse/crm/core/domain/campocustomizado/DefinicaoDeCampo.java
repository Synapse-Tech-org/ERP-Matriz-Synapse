package com.synapse.crm.core.domain.campocustomizado;

import java.util.List;
import java.util.Objects;

import com.synapse.crm.core.domain.campocustomizado.CampoCustomizadoRecusadoException.Motivo;

/** O que a gestao informa ao criar ou editar um campo, ja conferido e aparado. */
public record DefinicaoDeCampo(
        String rotulo, TipoCampoCustomizado tipo, List<String> opcoes, boolean obrigatorio, boolean filtravel) {

    private static final int TAMANHO_DO_TEXTO = 120;
    private static final int MAXIMO_DE_OPCOES = 100;

    public DefinicaoDeCampo {
        rotulo = rotulo == null ? "" : rotulo.strip();
        if (ChaveDeCampo.normalizar(rotulo).isEmpty() || rotulo.length() > TAMANHO_DO_TEXTO) {
            throw invalido("informe um rotulo com letras ou numeros, com ate " + TAMANHO_DO_TEXTO + " caracteres");
        }
        if (tipo == null) {
            throw invalido("informe o tipo do campo");
        }
        opcoes = tipo == TipoCampoCustomizado.LISTA ? aparadas(opcoes) : List.of();
    }

    private static List<String> aparadas(List<String> opcoes) {
        List<String> aparadas = opcoes == null
                ? List.of()
                : opcoes.stream()
                        .filter(Objects::nonNull)
                        .map(String::strip)
                        .filter(opcao -> !opcao.isEmpty())
                        .distinct()
                        .toList();
        if (aparadas.isEmpty()
                || aparadas.size() > MAXIMO_DE_OPCOES
                || aparadas.stream().anyMatch(opcao -> opcao.length() > TAMANHO_DO_TEXTO)) {
            throw invalido("uma lista precisa de 1 a " + MAXIMO_DE_OPCOES + " opcoes, com ate "
                    + TAMANHO_DO_TEXTO + " caracteres cada");
        }
        return aparadas;
    }

    private static CampoCustomizadoRecusadoException invalido(String mensagem) {
        return new CampoCustomizadoRecusadoException(Motivo.CAMPO_INVALIDO, mensagem);
    }
}
