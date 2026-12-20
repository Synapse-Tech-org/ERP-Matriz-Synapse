package com.synapse.crm.catalogo.domain;

import static com.synapse.crm.catalogo.domain.Colunas.coluna;
import static com.synapse.crm.catalogo.domain.Colunas.pesquisavel;
import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class TextoDeBuscaTest {

    @Nested
    class Normalizar {

        @ParameterizedTest
        @CsvSource(delimiter = '|', value = {
            "Vidro Temperado 8mm|vidro temperado 8mm",
            "'  AÇÃO   e   reação  '|acao e reacao",
            "ÉÈÊË ñ ü|eeee n u",
            "''|''"
        })
        void semAcentoMinusculoEspacosColapsados(String entrada, String esperado) {
            assertThat(TextoDeBusca.normalizar(entrada)).isEqualTo(esperado);
        }

        @Test
        @DisplayName("tabulacao e quebra de linha viram um espaco")
        void espacosDeQualquerTipo() {
            assertThat(TextoDeBusca.normalizar("Pão\tde\n\n Queijo")).isEqualTo("pao de queijo");
        }

        @Test
        void nuloViraVazio() {
            assertThat(TextoDeBusca.normalizar(null)).isEmpty();
        }

        @Test
        @DisplayName("NFC e NFD do mesmo texto normalizam igual (gravacao e consulta casam)")
        void formasUnicodeEquivalentes() {
            String nfc = "Acr\u00edlico";
            String nfd = "Acri\u0301lico";
            assertThat(TextoDeBusca.normalizar(nfc)).isEqualTo(TextoDeBusca.normalizar(nfd)).isEqualTo("acrilico");
        }
    }

    @Nested
    class Montar {

        @Test
        @DisplayName("nome, codigo e colunas pesquisaveis ativas, na ordem da tela, separados por ' | '")
        void montaNaOrdem() {
            List<ColunaDoProduto> colunas = new ArrayList<>(Colunas.padrao());
            colunas.add(pesquisavel("cor", TipoDeColuna.LISTA, 35));
            Map<String, Object> valores = Map.of(
                    "descricao", "Vidro de SEGURANÇA", "cor", "Azul", "preco", new BigDecimal("189.90"));

            String busca = TextoDeBusca.montar("Vidro Temperado", "VT-8", valores, colunas);

            assertThat(busca).isEqualTo("vidro temperado | vt-8 | azul | vidro de seguranca");
        }

        @Test
        @DisplayName("coluna nao pesquisavel, desativada ou SIM_NAO nao entra")
        void soOQueEPesquisavel() {
            ColunaDoProduto descricao = pesquisavel("descricao", TipoDeColuna.TEXTO_LONGO, 40);
            ColunaDoProduto marca = Colunas.inativa(pesquisavel("marca", TipoDeColuna.TEXTO, 50));
            ColunaDoProduto temperado = pesquisavel("temperado", TipoDeColuna.SIM_NAO, 60);
            ColunaDoProduto preco = coluna("preco", TipoDeColuna.MOEDA);

            String busca = TextoDeBusca.montar("Box", null,
                    Map.of("descricao", "Banheiro", "marca", "Blindex", "temperado", true, "preco", 10),
                    List.of(descricao, marca, temperado, preco));

            assertThat(busca).isEqualTo("box | banheiro");
        }

        @Test
        @DisplayName("numero entra em notacao simples; codigo so com a coluna codigo pesquisavel")
        void numerosECodigo() {
            ColunaDoProduto espessura = pesquisavel("espessura", TipoDeColuna.NUMERO, 30);
            ColunaDoProduto codigoNaoPesquisavel = new ColunaDoProduto(UUID.randomUUID(), "codigo", "Codigo",
                    TipoDeColuna.TEXTO, List.of(), 20, false, false, true, null, true, true,
                    ColunaDoProduto.Origem.MANUAL, 0);

            String busca = TextoDeBusca.montar("Vidro", "VT-8", Map.of("espessura", new BigDecimal("1E+1")),
                    List.of(codigoNaoPesquisavel, espessura));

            assertThat(busca).isEqualTo("vidro | 10");
        }

        @Test
        @DisplayName("corta em 8.000 caracteres")
        void cortaNoMaximo() {
            ColunaDoProduto descricao = pesquisavel("descricao", TipoDeColuna.TEXTO_LONGO, 40);
            ColunaDoProduto obs = pesquisavel("obs", TipoDeColuna.TEXTO_LONGO, 50);

            String busca = TextoDeBusca.montar("x", null,
                    Map.of("descricao", "a".repeat(5_000), "obs", "b".repeat(5_000)), List.of(descricao, obs));

            assertThat(busca).hasSize(TextoDeBusca.MAXIMO).startsWith("x | aaa").endsWith("b");
        }

        @Test
        @DisplayName("sem valores nem colunas: so o nome")
        void soNome() {
            assertThat(TextoDeBusca.montar("Espelho", "E1", null, List.of())).isEqualTo("espelho");
        }
    }

    @Nested
    class Termos {

        @Test
        @DisplayName("descarta palavras vazias e termos de 1 caractere, quebra em pontuacao, sem repetir")
        void termosUteis() {
            assertThat(TextoDeBusca.termos("Você tem vidro temperado de 8mm? Quero o VIDRO, cor: incolor!"))
                    .containsExactly("vidro", "temperado", "8mm", "cor", "incolor");
        }

        @Test
        void codigoComHifenViraPartes() {
            assertThat(TextoDeBusca.termos("VT-8 AB-12")).containsExactly("vt", "ab", "12");
        }

        @Test
        @DisplayName("no maximo 8 termos")
        void maximoDeOito() {
            assertThat(TextoDeBusca.termos("aa bb cc dd ee ff gg hh ii jj")).hasSize(8).endsWith("hh");
        }

        @Test
        @DisplayName("pergunta sem termo util devolve lista vazia")
        void semTermoUtil() {
            assertThat(TextoDeBusca.termos("o que você tem para mim? e")).containsExactly("que", "mim");
            assertThat(TextoDeBusca.termos("de da do ? !")).isEmpty();
            assertThat(TextoDeBusca.termos(null)).isEmpty();
            assertThat(TextoDeBusca.termos("   ")).isEmpty();
        }
    }
}
