package com.synapse.crm.catalogo.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class LeituraDeTextoTest {

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "1.234,56|1234.56",
        "1234,56|1234.56",
        "1234.56|1234.56",
        "1,234.56|1234.56",
        "R$ 12,90|12.90",
        "r$12,90|12.90",
        "R$ 1.234.567,89|1234567.89",
        "1.234|1234",
        "1.234.567|1234567",
        "1,234,567|1234567",
        "0.125|0.125",
        "12.5|12.5",
        "1234.5678|1234.5678",
        "-3,5|-3.5",
        "+7|7",
        "1 234,56|1234.56",
        "  42  |42",
        "0|0"
    })
    @DisplayName("le numero escrito em pt-BR, em notacao simples ou com R$")
    void numerosAceitos(String texto, String esperado) {
        assertThat(LeituraDeTexto.numero(texto)).hasValueSatisfying(
                n -> assertThat(n).isEqualByComparingTo(new BigDecimal(esperado)));
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "  ", "abc", "12a", "1e5", "1,2,3", "1.23.4", "1,234,56", "12.", ",5", ".5",
        "--5", "R$", "1.234,5.6", "12 kg", "∞"})
    @DisplayName("recusa o que nao e numero sem ambiguidade")
    void numerosRecusados(String texto) {
        assertThat(LeituraDeTexto.numero(texto)).isEmpty();
    }

    @ParameterizedTest
    @CsvSource({"sim,true", "SIM,true", "s,true", "x,true", "X,true", "1,true", "true,true", "Verdadeiro,true",
        "não,false", "nao,false", "N,false", "0,false", "false,false", "falso,false"})
    void simNaoAceitos(String texto, boolean esperado) {
        assertThat(LeituraDeTexto.simNao(texto)).contains(esperado);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "talvez", "2", "yes", "ok", "-"})
    void simNaoRecusados(String texto) {
        assertThat(LeituraDeTexto.simNao(texto)).isEmpty();
    }

    @org.junit.jupiter.api.Test
    void nulos() {
        assertThat(LeituraDeTexto.numero(null)).isEmpty();
        assertThat(LeituraDeTexto.simNao(null)).isEmpty();
    }
}
