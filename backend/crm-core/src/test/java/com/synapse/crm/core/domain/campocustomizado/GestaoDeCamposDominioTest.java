package com.synapse.crm.core.domain.campocustomizado;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class GestaoDeCamposDominioTest {

    @ParameterizedTest
    @CsvSource({
        "Número do convênio, numero_do_convenio",
        "  Peso (kg)  , peso_kg",
        "CEP, cep",
        "UF, campo_uf",
        "2ª via, campo_2a_via",
        "Data de Nascimento, data_nascimento",
        "Ordem, ordem_2"
    })
    void geraChaveNoFormatoDoBanco(String rotulo, String esperada) {
        String chave = ChaveDeCampo.doRotulo(rotulo, Set.of());

        assertThat(chave).isEqualTo(esperada).matches("^[a-z][a-z0-9_]{2,59}$");
    }

    @Test
    void chaveEmUsoGanhaSufixoSemPassarDoTamanho() {
        String longa = "a".repeat(80);
        String primeira = ChaveDeCampo.doRotulo(longa, Set.of());

        String segunda = ChaveDeCampo.doRotulo(longa, Set.of(primeira));

        assertThat(primeira).hasSize(60);
        assertThat(segunda).hasSize(60).endsWith("_2");
    }

    @Test
    void listaExigeOpcoesESoElaAsGuarda() {
        assertThatThrownBy(() -> definicao("Plano", TipoCampoCustomizado.LISTA, List.of(" ", "")))
                .isInstanceOf(CampoCustomizadoRecusadoException.class);
        assertThat(definicao("Plano", TipoCampoCustomizado.LISTA, List.of(" Ouro ", "Ouro", "Prata")).opcoes())
                .containsExactly("Ouro", "Prata");
        assertThat(definicao("Plano", TipoCampoCustomizado.TEXTO, List.of("Ouro")).opcoes()).isEmpty();
    }

    @Test
    void rotuloSemLetraNemNumeroERecusado() {
        assertThatThrownBy(() -> definicao(" -- ", TipoCampoCustomizado.TEXTO, List.of()))
                .isInstanceOf(CampoCustomizadoRecusadoException.class);
    }

    @Test
    void opcaoRetiradaContinuaAceitaParaQuemJaATinha() {
        CampoCustomizado plano = new CampoCustomizado(
                "plano", "Plano", TipoCampoCustomizado.LISTA, List.of("Ouro"), false, false, (short) 1);

        assertThat(ValidadorDeDadosCustomizados.validar(
                        Map.of("plano", "Prata"), List.of(plano), Map.of("plano", "Prata")))
                .containsEntry("plano", "Prata");
        assertThatThrownBy(() -> ValidadorDeDadosCustomizados.validar(
                        Map.of("plano", "Bronze"), List.of(plano), Map.of("plano", "Prata")))
                .isInstanceOf(DadosCustomizadosInvalidosException.class);
    }

    private static DefinicaoDeCampo definicao(String rotulo, TipoCampoCustomizado tipo, List<String> opcoes) {
        return new DefinicaoDeCampo(rotulo, tipo, opcoes, false, false);
    }
}
