package com.synapse.crm.catalogo.domain;

import static com.synapse.crm.catalogo.domain.Colunas.coluna;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;

import com.synapse.crm.catalogo.domain.ErroDeCampo.Motivo;

class ValoresDoProdutoTest {

    private static final List<ColunaDoProduto> COLUNAS = List.of(
            coluna("titulo", TipoDeColuna.TEXTO, 10, List.of()),
            coluna("detalhes", TipoDeColuna.TEXTO_LONGO, 20, List.of()),
            coluna("espessura", TipoDeColuna.NUMERO, 30, List.of()),
            coluna("preco", TipoDeColuna.MOEDA, 40, List.of()),
            coluna("temperado", TipoDeColuna.SIM_NAO, 50, List.of()),
            coluna("cor", TipoDeColuna.LISTA, 60, List.of("Incolor", "Fumê", "Verde")),
            coluna("site", TipoDeColuna.URL, 70, List.of()));

    @Nested
    @DisplayName("entrada valida")
    class Validos {

        @Test
        @DisplayName("normaliza cada tipo e devolve na ordem das colunas")
        void normalizaCadaTipo() {
            Map<String, Object> entrada = new LinkedHashMap<>();
            entrada.put("site", " https://exemplo.com.br/vidro?x=1 ");
            entrada.put("cor", "fume");
            entrada.put("temperado", "Sim");
            entrada.put("preco", "R$ 1.234,5");
            entrada.put("espessura", 8.50);
            entrada.put("detalhes", "  Para box  ");
            entrada.put("titulo", 42);

            var validacao = ValoresDoProduto.validar(entrada, COLUNAS);

            assertThat(validacao.valida()).as(validacao.erros().toString()).isTrue();
            Map<String, Object> mapa = validacao.valores().comoMapa();
            assertThat(mapa.keySet())
                    .containsExactly("titulo", "detalhes", "espessura", "preco", "temperado", "cor", "site");
            assertThat(mapa)
                    .containsEntry("titulo", "42")
                    .containsEntry("detalhes", "Para box")
                    .containsEntry("espessura", new BigDecimal("8.5"))
                    .containsEntry("preco", new BigDecimal("1234.50"))
                    .containsEntry("temperado", Boolean.TRUE)
                    .containsEntry("cor", "Fumê")
                    .containsEntry("site", "https://exemplo.com.br/vidro?x=1");
        }

        @Test
        @DisplayName("JSON tipado: booleano, inteiro e BigDecimal passam direto")
        void jsonTipado() {
            var validacao = ValoresDoProduto.validar(
                    Map.of("temperado", false, "espessura", 10, "preco", new BigDecimal("0.005")), COLUNAS);

            assertThat(validacao.erros()).isEmpty();
            assertThat(validacao.valores().comoMapa())
                    .containsEntry("temperado", Boolean.FALSE)
                    .containsEntry("espessura", BigDecimal.TEN)
                    .containsEntry("preco", new BigDecimal("0.01"));
        }

        @Test
        @DisplayName("vazio, branco e nulo sao 'sem valor' e nao entram no mapa")
        void vazios() {
            Map<String, Object> entrada = new HashMap<>();
            entrada.put("titulo", "   ");
            entrada.put("detalhes", null);
            entrada.put("cor", "");

            var validacao = ValoresDoProduto.validar(entrada, COLUNAS);

            assertThat(validacao.valida()).isTrue();
            assertThat(validacao.valores().vazio()).isTrue();
            assertThat(ValoresDoProduto.validar(null, COLUNAS).valores()).isEqualTo(ValoresDoProduto.vazios());
        }

        @Test
        @DisplayName("limites exatos sao aceitos")
        void limitesExatos() {
            var validacao = ValoresDoProduto.validar(Map.of(
                    "titulo", "t".repeat(500),
                    "detalhes", "d".repeat(5_000),
                    "preco", "999.999.999,99",
                    "site", "https://e.com/" + "a".repeat(2_000 - 14)), COLUNAS);

            assertThat(validacao.erros()).isEmpty();
            assertThat(validacao.valores().valor("preco")).contains(new BigDecimal("999999999.99"));
        }

        @Test
        @DisplayName("o mapa devolvido e somente leitura")
        void imutavel() {
            Map<String, Object> mapa = ValoresDoProduto.validar(Map.of("titulo", "x"), COLUNAS).valores().comoMapa();
            assertThatThrownBy(() -> mapa.put("titulo", "y")).isInstanceOf(UnsupportedOperationException.class);
        }
    }

    @Nested
    @DisplayName("entrada recusada, com erro por campo")
    class Recusados {

        @Test
        @DisplayName("cada tipo recusa o que nao cabe nele")
        void porTipo() {
            Map<String, Object> entrada = new LinkedHashMap<>();
            entrada.put("titulo", "t".repeat(501));
            entrada.put("detalhes", List.of("lista"));
            entrada.put("espessura", "doze");
            entrada.put("preco", "-1,00");
            entrada.put("temperado", "talvez");
            entrada.put("cor", "Azul");
            entrada.put("site", "ftp://exemplo.com");

            var validacao = ValoresDoProduto.validar(entrada, COLUNAS);

            assertThat(validacao.valida()).isFalse();
            assertThat(validacao.erros()).containsExactlyInAnyOrder(
                    new ErroDeCampo("titulo", Motivo.TEXTO_GRANDE_DEMAIS),
                    new ErroDeCampo("detalhes", Motivo.TEXTO_INVALIDO),
                    new ErroDeCampo("espessura", Motivo.NUMERO_INVALIDO),
                    new ErroDeCampo("preco", Motivo.MOEDA_FORA_DA_FAIXA),
                    new ErroDeCampo("temperado", Motivo.SIM_NAO_INVALIDO),
                    new ErroDeCampo("cor", Motivo.OPCAO_INVALIDA),
                    new ErroDeCampo("site", Motivo.URL_INVALIDA));
            assertThat(validacao.valores().vazio()).isTrue();
        }

        @Test
        @DisplayName("um passo alem de cada limite e recusado")
        void alemDosLimites() {
            var validacao = ValoresDoProduto.validar(Map.of(
                    "detalhes", "d".repeat(5_001),
                    "preco", "1.000.000.000,00",
                    "espessura", new BigDecimal("1000000000000000"),
                    "site", "https://e.com/" + "a".repeat(2_000 - 13)), COLUNAS);

            assertThat(validacao.erros()).extracting(ErroDeCampo::motivo).containsExactlyInAnyOrder(
                    Motivo.TEXTO_GRANDE_DEMAIS, Motivo.MOEDA_FORA_DA_FAIXA, Motivo.NUMERO_FORA_DA_FAIXA,
                    Motivo.URL_INVALIDA);
        }

        @Test
        @DisplayName("URL sem host, com espaco ou com esquema perigoso e recusada")
        void urlsRuins() {
            for (String url : List.of("https://", "http:///caminho", "https://exemplo .com", "javascript:alert(1)",
                    "exemplo.com", "//exemplo.com")) {
                assertThat(ValoresDoProduto.validar(Map.of("site", url), COLUNAS).erros())
                        .as(url).containsExactly(new ErroDeCampo("site", Motivo.URL_INVALIDA));
            }
        }

        @Test
        @DisplayName("numero nao finito e recusado")
        void naoFinito() {
            assertThat(ValoresDoProduto.validar(Map.of("espessura", Double.NaN), COLUNAS).erros())
                    .containsExactly(new ErroDeCampo("espessura", Motivo.NUMERO_INVALIDO));
            assertThat(ValoresDoProduto.validar(Map.of("preco", Double.POSITIVE_INFINITY), COLUNAS).erros())
                    .containsExactly(new ErroDeCampo("preco", Motivo.NUMERO_INVALIDO));
        }

        @Test
        @DisplayName("chave desconhecida, coluna desativada e nome/codigo dentro de valores sao recusados")
        void colunaInexistente() {
            List<ColunaDoProduto> colunas = new ArrayList<>(COLUNAS);
            colunas.add(Colunas.inativa(coluna("marca", TipoDeColuna.TEXTO)));
            colunas.addAll(Colunas.padrao().subList(0, 2));

            var validacao = ValoresDoProduto.validar(
                    Map.of("inventada", "x", "marca", "Blindex", "nome", "Box", "codigo", "B1"), colunas);

            assertThat(validacao.erros()).extracting(ErroDeCampo::campo)
                    .containsExactlyInAnyOrder("inventada", "marca", "nome", "codigo");
            assertThat(validacao.erros()).extracting(ErroDeCampo::motivo).containsOnly(Motivo.COLUNA_INEXISTENTE);
        }

        @Test
        @DisplayName("coluna obrigatoria sem valor; obrigatoria desativada nao conta")
        void obrigatoria() {
            ColunaDoProduto medida = Colunas.obrigatoria("medida", TipoDeColuna.TEXTO);
            ColunaDoProduto antiga = Colunas.inativa(Colunas.obrigatoria("antiga", TipoDeColuna.TEXTO));

            var semValor = ValoresDoProduto.validar(Map.of("medida", " "), List.of(medida, antiga));
            var comValor = ValoresDoProduto.validar(Map.of("medida", "2x1"), List.of(medida, antiga));

            assertThat(semValor.erros()).containsExactly(new ErroDeCampo("medida", Motivo.OBRIGATORIO));
            assertThat(comValor.valida()).isTrue();
        }

        @Test
        @DisplayName("o conjunto acima de 64 KB e recusado como 'valores'")
        void conjuntoGrandeDemais() {
            List<ColunaDoProduto> colunas = new ArrayList<>();
            Map<String, Object> entrada = new HashMap<>();
            for (int i = 0; i < 14; i++) {
                colunas.add(coluna("texto_" + i, TipoDeColuna.TEXTO_LONGO));
                entrada.put("texto_" + i, "ç".repeat(2_400));
            }

            var validacao = ValoresDoProduto.validar(entrada, colunas);

            assertThat(validacao.erros()).containsExactly(
                    new ErroDeCampo(ErroDeCampo.CAMPO_VALORES, Motivo.VALORES_GRANDES_DEMAIS));
        }

        @Test
        @DisplayName("o erro nunca carrega o valor recusado")
        void erroSemValor() {
            var validacao = ValoresDoProduto.validar(Map.of("espessura", "segredo-da-celula"), COLUNAS);

            assertThat(validacao.erros().toString()).doesNotContain("segredo-da-celula");
        }
    }
}
