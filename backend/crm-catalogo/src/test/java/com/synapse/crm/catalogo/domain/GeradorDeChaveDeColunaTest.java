package com.synapse.crm.catalogo.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashSet;
import java.util.Set;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class GeradorDeChaveDeColunaTest {

    @ParameterizedTest
    @CsvSource(delimiter = '|', value = {
        "Cor|cor",
        "Preço à vista (R$)|preco_a_vista_r",
        "  Espessura - mm  |espessura_mm",
        "2ª linha|c_2_linha",
        "10 cm|c_10_cm",
        "Cd|c_cd",
        "X|c_x",
        "???|coluna",
        "日本|coluna",
        "Nome|nome_2",
        "Código|codigo_2",
        "Ativo|ativo_2"
    })
    @DisplayName("gera a chave no formato do CHECK e evita as reservadas")
    void formato(String rotulo, String esperada) {
        String chave = GeradorDeChaveDeColuna.gerar(rotulo, Set.of());

        assertThat(chave).isEqualTo(esperada).matches(ColunaDoProduto.CHAVE_SEGURA);
    }

    @Test
    @DisplayName("chave em uso ganha sufixo _2, _3 sem passar de 60 caracteres")
    void sufixos() {
        String longa = "Descrição ".repeat(10);
        Set<String> emUso = new HashSet<>();

        String primeira = GeradorDeChaveDeColuna.gerar(longa, emUso);
        emUso.add(primeira);
        String segunda = GeradorDeChaveDeColuna.gerar(longa, emUso);
        emUso.add(segunda);
        String terceira = GeradorDeChaveDeColuna.gerar(longa, emUso);

        assertThat(primeira).hasSizeLessThanOrEqualTo(60).doesNotEndWith("_").matches(ColunaDoProduto.CHAVE_SEGURA);
        assertThat(segunda).hasSizeLessThanOrEqualTo(60).endsWith("_2").matches(ColunaDoProduto.CHAVE_SEGURA);
        assertThat(terceira).hasSizeLessThanOrEqualTo(60).endsWith("_3").matches(ColunaDoProduto.CHAVE_SEGURA);
    }

    @Test
    @DisplayName("rotulo de 80 letras corta em 60")
    void corta() {
        assertThat(GeradorDeChaveDeColuna.gerar("a".repeat(80), Set.of())).isEqualTo("a".repeat(60));
        assertThat(GeradorDeChaveDeColuna.gerar("a".repeat(80), Set.of("a".repeat(60))))
                .isEqualTo("a".repeat(58) + "_2");
    }

    @Test
    @DisplayName("rotulos diferentes com a mesma normalizacao viram cor e cor_2")
    void mesmaNormalizacao() {
        assertThat(GeradorDeChaveDeColuna.gerar("COR", Set.of("cor"))).isEqualTo("cor_2");
        assertThat(GeradorDeChaveDeColuna.gerar("Cor!", Set.of("cor", "cor_2"))).isEqualTo("cor_3");
    }
}
