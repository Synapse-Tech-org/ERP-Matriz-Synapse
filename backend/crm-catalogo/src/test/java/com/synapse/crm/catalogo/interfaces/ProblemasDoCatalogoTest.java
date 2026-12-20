package com.synapse.crm.catalogo.interfaces;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;

class ProblemasDoCatalogoTest {

    /** Tabela 3.6 do desenho, copiada a mao de proposito: o teste nao pode derivar do codigo que testa. */
    private static final Map<Motivo, Integer> TABELA = tabela();

    private final ProblemasDoCatalogo problemas = new ProblemasDoCatalogo();

    @ParameterizedTest
    @EnumSource(Motivo.class)
    @DisplayName("cada motivo vira o status da tabela 3.6, com type e codigo do desenho")
    void statusTypeECodigo(Motivo motivo) {
        ResponseEntity<ProblemDetail> resposta = problemas.tratar(new FalhaDoCatalogo(motivo));
        ProblemDetail corpo = resposta.getBody();

        assertThat(TABELA).as("motivo sem linha na tabela do teste").containsKey(motivo);
        assertThat(resposta.getStatusCode().value()).isEqualTo(TABELA.get(motivo));
        assertThat(corpo.getStatus()).isEqualTo(TABELA.get(motivo));
        assertThat(corpo.getType().toString()).isEqualTo(
                "https://synapse.crm/problemas/catalogo/" + motivo.name().toLowerCase().replace('_', '-'));
        assertThat(corpo.getProperties()).containsEntry("codigo", "CATALOGO_" + motivo.name());
        assertThat(corpo.getTitle()).isNotBlank();
        assertThat(corpo.getDetail()).isNotBlank().doesNotContain(motivo.name());
    }

    @ParameterizedTest
    @EnumSource(Motivo.class)
    @DisplayName("Retry-After: 5 em todo 503, e so nele")
    void retryAfter(Motivo motivo) {
        ResponseEntity<ProblemDetail> resposta = problemas.tratar(new FalhaDoCatalogo(motivo));

        if (TABELA.get(motivo) == 503) {
            assertThat(resposta.getHeaders().getFirst(HttpHeaders.RETRY_AFTER)).isEqualTo("5");
        } else {
            assertThat(resposta.getHeaders().containsKey(HttpHeaders.RETRY_AFTER)).isFalse();
        }
    }

    @Test
    @DisplayName("JSON ilegivel vira 400 ENTRADA_INVALIDA sem repetir trecho do corpo")
    void corpoIlegivelNaoEcoaConteudo() {
        var ilegivel = new org.springframework.http.converter.HttpMessageNotReadableException(
                "Cannot deserialize value of type `java.lang.Integer` from String \"segredo-do-corpo\"",
                new org.springframework.mock.http.MockHttpInputMessage(new byte[0]));

        ResponseEntity<ProblemDetail> resposta = problemas.corpoIlegivel(ilegivel);

        assertThat(resposta.getStatusCode().value()).isEqualTo(400);
        assertThat(resposta.getBody().getProperties()).containsEntry("codigo", "CATALOGO_ENTRADA_INVALIDA");
        assertThat(resposta.getBody().toString()).doesNotContain("segredo-do-corpo");
    }

    @Test
    @DisplayName("propriedades extras sao copiadas; codigo do contrato nao e sobrescrito")
    void propriedadesExtras() {
        var erros = List.of(Map.of("campo", "preco", "motivo", "NUMERO_INVALIDO"));
        ProblemDetail corpo = problemas.tratar(new FalhaDoCatalogo(Motivo.VALORES_INVALIDOS,
                Map.of("erros", erros, "codigo", "FORJADO"))).getBody();

        assertThat(corpo.getProperties()).containsEntry("erros", erros)
                .containsEntry("codigo", "CATALOGO_VALORES_INVALIDOS");
    }

    @Test
    @DisplayName("detalhe proprio da falha substitui o texto padrao")
    void detalheProprio() {
        ProblemDetail corpo = problemas.tratar(
                new FalhaDoCatalogo(Motivo.PLANILHA_INVALIDA, "A planilha tem mais de 50.000 linhas.", null)).getBody();

        assertThat(corpo.getDetail()).isEqualTo("A planilha tem mais de 50.000 linhas.");
    }

    @Test
    @DisplayName("o advice so vale para os controllers do catalogo")
    void restritoAoPacote() {
        RestControllerAdvice advice = ProblemasDoCatalogo.class.getAnnotation(RestControllerAdvice.class);

        assertThat(advice.basePackages()).containsExactly("com.synapse.crm.catalogo");
    }

    private static Map<Motivo, Integer> tabela() {
        Map<Motivo, Integer> t = new EnumMap<>(Motivo.class);
        List.of(Motivo.CATALOGO_DESLIGADO, Motivo.NAO_ENCONTRADO).forEach(m -> t.put(m, 404));
        List.of(Motivo.ENTRADA_INVALIDA, Motivo.FILTRO_INVALIDO).forEach(m -> t.put(m, 400));
        List.of(Motivo.CONFLITO_DE_VERSAO, Motivo.CODIGO_EM_USO, Motivo.IMPORTACAO_EM_ANDAMENTO,
                Motivo.EXPORTACAO_EM_ANDAMENTO, Motivo.ENVIOS_DE_FOTO_PENDENTES, Motivo.IMPORTACOES_ABERTAS)
                .forEach(m -> t.put(m, 409));
        t.put(Motivo.ARQUIVO_GRANDE_DEMAIS, 413);
        t.put(Motivo.TIPO_DE_ARQUIVO, 415);
        List.of(Motivo.VALORES_INVALIDOS, Motivo.LIMITE_DE_COLUNAS, Motivo.COLUNA_FIXA, Motivo.TIPO_INCOMPATIVEL,
                Motivo.OPCAO_EM_USO, Motivo.OBRIGATORIA_COM_VAZIOS, Motivo.CAMPO_DO_ERP, Motivo.PLANILHA_INVALIDA,
                Motivo.PLANILHA_NAO_PUBLICA, Motivo.LINK_INVALIDO).forEach(m -> t.put(m, 422));
        List.of(Motivo.STORAGE_INDISPONIVEL, Motivo.GOOGLE_INDISPONIVEL, Motivo.LEITURA_DE_PLANILHA_OCUPADA).forEach(m -> t.put(m, 503));
        return t;
    }
}
