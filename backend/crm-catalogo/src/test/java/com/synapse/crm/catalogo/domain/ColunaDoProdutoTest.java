package com.synapse.crm.catalogo.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class ColunaDoProdutoTest {

    @ParameterizedTest
    @ValueSource(strings = {"ab", "1abc", "_abc", "Abc", "abc-d", "ab c", "cor_é"})
    @DisplayName("recusa chave fora do padrao do CHECK da V150")
    void recusaChaveInsegura(String chave) {
        assertThatThrownBy(() -> coluna(chave, TipoDeColuna.TEXTO, List.of(), null))
                .isInstanceOf(ColunaInvalidaException.class);
    }

    @Test
    @DisplayName("recusa chave com mais de 60 caracteres e aceita exatamente 60")
    void tamanhoDaChave() {
        assertThat(coluna("a".repeat(60), TipoDeColuna.TEXTO, List.of(), null).chave()).hasSize(60);
        assertThatThrownBy(() -> coluna("a".repeat(61), TipoDeColuna.TEXTO, List.of(), null))
                .isInstanceOf(ColunaInvalidaException.class);
    }

    @Test
    @DisplayName("rotulo e aparado; vazio ou acima de 80 caracteres e recusado")
    void rotulo() {
        assertThat(new ColunaDoProduto(UUID.randomUUID(), "cor", "  Cor  ", TipoDeColuna.TEXTO, null, 1, false,
                false, true, null, true, false, ColunaDoProduto.Origem.MANUAL, 0).rotulo()).isEqualTo("Cor");
        for (String invalido : Arrays.asList(null, "   ", "x".repeat(81))) {
            assertThatThrownBy(() -> new ColunaDoProduto(UUID.randomUUID(), "cor", invalido, TipoDeColuna.TEXTO,
                    null, 1, false, false, true, null, true, false, ColunaDoProduto.Origem.MANUAL, 0))
                    .isInstanceOf(ColunaInvalidaException.class);
        }
    }

    @Test
    @DisplayName("LISTA exige de 1 a 100 opcoes de ate 60 caracteres, aparadas e sem repeticao")
    void opcoesDaLista() {
        assertThat(coluna("cor", TipoDeColuna.LISTA, Arrays.asList(" Azul ", "Azul", "", null, "Verde"), null)
                .opcoes()).containsExactly("Azul", "Verde");
        assertThatThrownBy(() -> coluna("cor", TipoDeColuna.LISTA, List.of(" "), null))
                .isInstanceOf(ColunaInvalidaException.class);
        assertThatThrownBy(() -> coluna("cor", TipoDeColuna.LISTA, null, null))
                .isInstanceOf(ColunaInvalidaException.class);
        assertThatThrownBy(() -> coluna("cor", TipoDeColuna.LISTA, List.of("x".repeat(61)), null))
                .isInstanceOf(ColunaInvalidaException.class);
        List<String> centoEUma = IntStream.rangeClosed(1, 101).mapToObj(i -> "op" + i).toList();
        assertThatThrownBy(() -> coluna("cor", TipoDeColuna.LISTA, centoEUma, null))
                .isInstanceOf(ColunaInvalidaException.class);
        assertThat(coluna("cor", TipoDeColuna.LISTA, centoEUma.subList(0, 100), null).opcoes()).hasSize(100);
    }

    @Test
    @DisplayName("so LISTA guarda opcoes: os outros tipos descartam o que vier")
    void outrosTiposSemOpcoes() {
        assertThat(coluna("cor", TipoDeColuna.TEXTO, List.of("Azul"), null).opcoes()).isEmpty();
    }

    @Test
    @DisplayName("largura e opcional; quando existe, fica entre 60 e 800")
    void largura() {
        assertThat(coluna("cor", TipoDeColuna.TEXTO, List.of(), null).largura()).isNull();
        assertThat(coluna("cor", TipoDeColuna.TEXTO, List.of(), 60).largura()).isEqualTo(60);
        assertThat(coluna("cor", TipoDeColuna.TEXTO, List.of(), 800).largura()).isEqualTo(800);
        assertThatThrownBy(() -> coluna("cor", TipoDeColuna.TEXTO, List.of(), 59))
                .isInstanceOf(ColunaInvalidaException.class);
        assertThatThrownBy(() -> coluna("cor", TipoDeColuna.TEXTO, List.of(), 801))
                .isInstanceOf(ColunaInvalidaException.class);
    }

    @Test
    @DisplayName("nome e codigo sao colunas reais: nao guardam valor em valores")
    void colunasReais() {
        assertThat(coluna("nome", TipoDeColuna.TEXTO, List.of(), null).guardaValor()).isFalse();
        assertThat(coluna("codigo", TipoDeColuna.TEXTO, List.of(), null).ehColunaReal()).isTrue();
        assertThat(coluna("cor", TipoDeColuna.TEXTO, List.of(), null).guardaValor()).isTrue();
        assertThat(Colunas.inativa(coluna("cor", TipoDeColuna.TEXTO, List.of(), null)).guardaValor()).isFalse();
    }

    @Test
    @DisplayName("as opcoes devolvidas sao imutaveis")
    void opcoesImutaveis() {
        List<String> opcoes = coluna("cor", TipoDeColuna.LISTA, List.of("Azul"), null).opcoes();
        assertThatThrownBy(() -> opcoes.add("Verde")).isInstanceOf(UnsupportedOperationException.class);
    }

    private static ColunaDoProduto coluna(String chave, TipoDeColuna tipo, List<String> opcoes, Integer largura) {
        return new ColunaDoProduto(UUID.randomUUID(), chave, "Rotulo", tipo, opcoes, 1, false, false, true, largura,
                true, false, ColunaDoProduto.Origem.MANUAL, 0);
    }
}
