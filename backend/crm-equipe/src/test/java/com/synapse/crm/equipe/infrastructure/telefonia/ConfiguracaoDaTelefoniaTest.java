package com.synapse.crm.equipe.infrastructure.telefonia;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

import com.synapse.crm.equipe.application.telefonia.ConfiguracaoDoSoftphone.MetodoDtmf;
import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia;

/** Validacao das variaveis TELEFONIA_*: o que e aceito, o que vira 503 e o que nunca aparece em log. */
@ExtendWith(OutputCaptureExtension.class)
class ConfiguracaoDaTelefoniaTest {

    private static final String DOMINIO = "6f1c2b9e-0d4a-4c7e-9a51-3b2f8e7d1c00";
    private static final String TOKEN_FALSO = "token-falso-unitario";
    private static final String WSS = "wss://pabx.exemplo.test:7443";

    private final ObjectMapper json = new ObjectMapper();

    // --- API da central --------------------------------------------------------------------------------------

    @Test
    @DisplayName("https, domain_uuid e token: configurada; toString nao revela o token")
    void configuradaERedigida() {
        TelefoniaProperties config = propriedades("https://pabx.exemplo.test/", DOMINIO, TOKEN_FALSO, WSS, "", "", "");

        assertThat(config.apiConfigurada()).isTrue();
        assertThat(config.urlBase()).hasValueSatisfying(u -> assertThat(u.toString()).isEqualTo("https://pabx.exemplo.test"));
        assertThat(config.toString()).doesNotContain(TOKEN_FALSO).contains("REDACTED");
    }

    @Test
    @DisplayName("tudo vazio (padrao de hoje): nao configurada, sem excecao")
    void vaziaNaoConfigurada() {
        assertThat(propriedades("", "", "", "", "", "", "").apiConfigurada()).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "http://pabx.exemplo.test",
        "https://usuario:segredo@pabx.exemplo.test",
        "https://pabx.exemplo.test/api/v1",
        "https://pabx.exemplo.test?x=1",
        "ftp://pabx.exemplo.test",
        "nao e url"
    })
    @DisplayName("URL base insegura, com credencial embutida, caminho ou query: recusada")
    void urlBaseRecusada(String url) {
        assertThat(propriedades(url, DOMINIO, TOKEN_FALSO, WSS, "", "", "").apiConfigurada()).isFalse();
    }

    @Test
    @DisplayName("http so em loopback (servidor falso dos testes)")
    void httpSoEmLoopback() {
        assertThat(propriedades("http://127.0.0.1:9", DOMINIO, TOKEN_FALSO, WSS, "", "", "").apiConfigurada()).isTrue();
    }

    @Test
    @DisplayName("domain_uuid invalido ou token com espaco interno: nao configurada")
    void dominioOuTokenInvalidos() {
        assertThat(propriedades("https://pabx.exemplo.test", "nao-uuid", TOKEN_FALSO, WSS, "", "", "").apiConfigurada())
                .isFalse();
        assertThat(propriedades("https://pabx.exemplo.test", DOMINIO, "dois pedacos", WSS, "", "", "").apiConfigurada())
                .isFalse();
    }

    // --- parte do navegador ------------------------------------------------------------------------------------

    @Test
    @DisplayName("parametros validos: wss, ICE em JSON, DTMF e prefixo")
    void parametrosValidos() {
        var parametros = softphone(WSS, "[{\"urls\":[\"stun:stun.exemplo.test:3478\",\"turns:turn.exemplo.test:5349\"],"
                + "\"username\":\"u\",\"credential\":\"c\"}]", "info", "0").parametros();

        assertThat(parametros.wssUrl()).isEqualTo(WSS);
        assertThat(parametros.iceServers()).singleElement()
                .satisfies(s -> assertThat(s.urls()).containsExactly("stun:stun.exemplo.test:3478",
                        "turns:turn.exemplo.test:5349"));
        assertThat(parametros.metodoDtmf()).isEqualTo(MetodoDtmf.INFO);
        assertThat(parametros.prefixoDeSaida()).isEqualTo("0");
    }

    @Test
    @DisplayName("sem ICE e sem DTMF: lista vazia e RFC 2833 por padrao")
    void padroes() {
        var parametros = softphone(WSS, "", "", "").parametros();

        assertThat(parametros.iceServers()).isEmpty();
        assertThat(parametros.metodoDtmf()).isEqualTo(MetodoDtmf.RFC2833);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "ws://pabx.exemplo.test:7443", "https://pabx.exemplo.test", "wss://u:s@pabx.exemplo.test"})
    @DisplayName("WSS ausente, sem TLS ou com credencial embutida: 503 TELEFONIA_NAO_CONFIGURADA")
    void wssInvalida(String wss) {
        assertNaoConfigurada(softphone(wss, "", "", ""));
    }

    @Test
    @DisplayName("ICE, DTMF ou prefixo invalidos: 503, e o log cita so o nome da variavel, nunca o valor")
    void invalidasNaoVazamNoLog(CapturedOutput saida) {
        String iceComSegredo = "[{\"urls\":\"http://nao-e-ice\",\"credential\":\"segredo-turn-falso\"}]";

        assertNaoConfigurada(softphone(WSS, iceComSegredo, "", ""));
        assertNaoConfigurada(softphone(WSS, "", "SIP-NOTIFY", ""));
        assertNaoConfigurada(softphone(WSS, "", "", "0;9"));

        assertThat(saida.getAll())
                .contains("TELEFONIA_CONFIGURACAO_INVALIDA variavel=TELEFONIA_ICE_SERVERS")
                .contains("variavel=TELEFONIA_SIP_DTMF")
                .contains("variavel=TELEFONIA_DISCAGEM_PREFIXO")
                .doesNotContain("segredo-turn-falso")
                .doesNotContain("SIP-NOTIFY");
    }

    @Test
    @DisplayName("ServidorIce.toString nao revela a credencial TURN")
    void iceRedigido() {
        var parametros = softphone(WSS, "[{\"urls\":\"turn:turn.exemplo.test\",\"credential\":\"segredo-turn-falso\"}]",
                "", "").parametros();

        assertThat(parametros.iceServers().toString()).doesNotContain("segredo-turn-falso");
    }

    private void assertNaoConfigurada(ConfiguracaoDoSoftphonePorPropriedades configuracao) {
        assertThatThrownBy(configuracao::parametros)
                .isInstanceOf(FalhaDaTelefonia.class)
                .satisfies(e -> assertThat(((FalhaDaTelefonia) e).motivo())
                        .isEqualTo(FalhaDaTelefonia.Motivo.TELEFONIA_NAO_CONFIGURADA));
    }

    private ConfiguracaoDoSoftphonePorPropriedades softphone(String wss, String ice, String dtmf, String prefixo) {
        return new ConfiguracaoDoSoftphonePorPropriedades(
                propriedades("", "", "", wss, "pabx.exemplo.test", ice, dtmf, prefixo), json);
    }

    private static TelefoniaProperties propriedades(
            String url, String dominio, String token, String wss, String sipDominio, String ice, String dtmf) {
        return propriedades(url, dominio, token, wss, sipDominio, ice, dtmf, "");
    }

    private static TelefoniaProperties propriedades(String url, String dominio, String token, String wss,
            String sipDominio, String ice, String dtmf, String prefixo) {
        return new TelefoniaProperties(url, dominio, token, wss, sipDominio, ice, dtmf, prefixo,
                Duration.ofSeconds(3), Duration.ofSeconds(8), 262144, 20, 4, 10, 5, 50f, Duration.ofSeconds(30));
    }
}
