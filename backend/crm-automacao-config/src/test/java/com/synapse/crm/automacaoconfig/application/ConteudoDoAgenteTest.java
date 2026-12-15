package com.synapse.crm.automacaoconfig.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import com.synapse.crm.automacaoconfig.domain.ConfiguracaoAutomacaoInvalidaException;

class ConteudoDoAgenteTest {

    private final ConteudoDoAgente conteudo = new ConteudoDoAgente(new ObjectMapper());

    @ParameterizedTest
    @ValueSource(strings = {"OBRIGATORIO", "NAO_OBRIGATORIO", "ESCOLHA"})
    @DisplayName("atendente_indisponivel aceita os tres valores")
    void atendenteIndisponivelAceitaOsTresValores(String valor) {
        assertThatCode(() -> conteudo.validar("ia.distribuicao.lista.atendente_indisponivel", valor))
                .doesNotThrowAnyException();
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "escolha", "TALVEZ", "OBRIGATORIO "})
    @DisplayName("atendente_indisponivel recusa qualquer outro valor, inclusive vazio")
    void atendenteIndisponivelRecusaOutrosValores(String valor) {
        assertThatThrownBy(() -> conteudo.validar("ia.distribuicao.lista.atendente_indisponivel", valor))
                .isInstanceOf(ConfiguracaoAutomacaoInvalidaException.class)
                .hasMessageContaining("ia.distribuicao.lista.atendente_indisponivel");
    }

    @Test
    @DisplayName("nome: vazio e ate 100 caracteres valem; 101 e recusado")
    void nomeTemLimiteDe100() {
        assertThatCode(() -> conteudo.validar("ia.perfil.nome", "")).doesNotThrowAnyException();
        assertThatCode(() -> conteudo.validar("ia.perfil.nome", "n".repeat(100))).doesNotThrowAnyException();
        assertThatThrownBy(() -> conteudo.validar("ia.perfil.nome", "n".repeat(101)))
                .isInstanceOf(ConfiguracaoAutomacaoInvalidaException.class)
                .hasMessageContaining("100");
    }

    @Test
    @DisplayName("instrucoes: vazio e ate 4000 caracteres valem; 4001 e recusado")
    void instrucoesTemLimiteDe4000() {
        assertThatCode(() -> conteudo.validar("ia.perfil.instrucoes", "")).doesNotThrowAnyException();
        assertThatCode(() -> conteudo.validar("ia.perfil.instrucoes", "x".repeat(4000))).doesNotThrowAnyException();
        assertThatThrownBy(() -> conteudo.validar("ia.perfil.instrucoes", "x".repeat(4001)))
                .isInstanceOf(ConfiguracaoAutomacaoInvalidaException.class)
                .hasMessageContaining("4000");
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "Formal", "Equilibrado", "Próximo"})
    void tomAceitaVazioEAsTresOpcoes(String valor) {
        assertThatCode(() -> conteudo.validar("ia.perfil.tom", valor)).doesNotThrowAnyException();
    }

    @ParameterizedTest
    @ValueSource(strings = {"formal", "Proximo", "Animado", " "})
    void tomRecusaOutrosValores(String valor) {
        assertThatThrownBy(() -> conteudo.validar("ia.perfil.tom", valor))
                .isInstanceOf(ConfiguracaoAutomacaoInvalidaException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "Curtas", "Médias", "Detalhadas"})
    void tamanhoAceitaVazioEAsTresOpcoes(String valor) {
        assertThatCode(() -> conteudo.validar("ia.perfil.tamanho", valor)).doesNotThrowAnyException();
    }

    @ParameterizedTest
    @ValueSource(strings = {"Medias", "curtas", "Longas"})
    void tamanhoRecusaOutrosValores(String valor) {
        assertThatThrownBy(() -> conteudo.validar("ia.perfil.tamanho", valor))
                .isInstanceOf(ConfiguracaoAutomacaoInvalidaException.class);
    }

    @Test
    @DisplayName("chaves que nao sao do conteudo do agente continuam livres")
    void outrasChavesNaoSaoValidadasAqui() {
        assertThatCode(() -> conteudo.validar("ia.perfil.outra", "qualquer coisa")).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("ATENDENTE_ESCOLHIDO_INDISPONIVEL e uma mensagem do sistema valida")
    void mensagemDoAtendenteEscolhidoIndisponivel() {
        var mensagens = conteudo.mensagensAtivas(
                "[{\"chave\":\"ATENDENTE_ESCOLHIDO_INDISPONIVEL\",\"texto\":\"Nao esta online.\",\"ativo\":true}]");

        assertThat(mensagens).hasSize(1);
        assertThat(mensagens.get(0).chave()).isEqualTo(ConteudoDoAgente.TipoMensagem.ATENDENTE_ESCOLHIDO_INDISPONIVEL);
    }
}
