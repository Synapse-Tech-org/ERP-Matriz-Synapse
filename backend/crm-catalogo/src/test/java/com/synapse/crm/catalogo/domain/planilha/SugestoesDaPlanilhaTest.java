package com.synapse.crm.catalogo.domain.planilha;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.Test;

import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TipoDeColuna;

class SugestoesDaPlanilhaTest {

    @Test
    void sugereColunaPorRotuloIgualSinonimoESimilaridade() {
        List<ColunaDoProduto> colunas = new ArrayList<>(ColunasDaPlanilha.padrao());
        colunas.add(ColunasDaPlanilha.coluna("cor_predominante", "Cor predominante", TipoDeColuna.TEXTO));

        List<Optional<String>> sugestao = SugestaoDeMapeamento.sugerir(
                List.of("Descrição do produto", "SKU", "Valor", "Qtd", "Cor predominant", "Fornecedor"), colunas);

        assertThat(sugestao).containsExactly(Optional.of("nome"), Optional.of("codigo"), Optional.of("preco"),
                Optional.of("estoque"), Optional.of("cor_predominante"), Optional.empty());
    }

    @Test
    void cadaColunaDoCatalogoESugeridaUmaVezSo() {
        List<Optional<String>> sugestao = SugestaoDeMapeamento.sugerir(List.of("Preço", "Valor", "preco"),
                ColunasDaPlanilha.padrao());

        assertThat(sugestao.stream().flatMap(Optional::stream)).containsExactly("preco");
    }

    @Test
    void rotuloComAcentoECaixaDiferenteContaComoIgual() {
        assertThat(SugestaoDeMapeamento.sugerir(List.of("  ESTOQUE "), ColunasDaPlanilha.padrao()))
                .containsExactly(Optional.of("estoque"));
    }

    @Test
    void tipoPelaAmostra() {
        assertThat(SugestaoDeTipo.sugerir(List.of("R$ 12,90", "R$ 1.234,00"))).isEqualTo(TipoDeColuna.MOEDA);
        assertThat(SugestaoDeTipo.sugerir(List.of("12,90", "3,50", "7,00"))).isEqualTo(TipoDeColuna.MOEDA);
        assertThat(SugestaoDeTipo.sugerir(List.of("12", "3,5", "1000"))).isEqualTo(TipoDeColuna.NUMERO);
        assertThat(SugestaoDeTipo.sugerir(List.of("sim", "Não", "S"))).isEqualTo(TipoDeColuna.SIM_NAO);
        assertThat(SugestaoDeTipo.sugerir(List.of("Azul", "Verde", "Azul", "Verde", "Azul")))
                .isEqualTo(TipoDeColuna.LISTA);
        assertThat(SugestaoDeTipo.sugerir(List.of("https://exemplo.com/a.jpg"))).isEqualTo(TipoDeColuna.URL);
        assertThat(SugestaoDeTipo.sugerir(List.of("x".repeat(501)))).isEqualTo(TipoDeColuna.TEXTO_LONGO);
        assertThat(SugestaoDeTipo.sugerir(List.of("Vidro temperado", "Box"))).isEqualTo(TipoDeColuna.TEXTO);
    }

    @Test
    void amostraVaziaViraTexto() {
        assertThat(SugestaoDeTipo.sugerir(List.of("", " "))).isEqualTo(TipoDeColuna.TEXTO);
    }
}
