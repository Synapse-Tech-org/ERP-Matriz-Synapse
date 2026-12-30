package com.synapse.crm.app.observabilidade.sentry;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;

import org.junit.jupiter.api.Test;

class SentryPropertiesTest {

    @Test
    void valorVazioOuForaDoFormatoViraOPadraoSemDerrubarOBoot() {
        var propriedades = new SentryProperties(null, "Maria da Silva", "tag com espaço", "sim", Duration.ZERO, 0, -1);

        assertThat(propriedades.ligado()).isFalse();
        assertThat(propriedades.ambiente()).isEqualTo(SentryProperties.NAO_INFORMADO);
        assertThat(propriedades.versao()).isEqualTo(SentryProperties.NAO_INFORMADO);
        assertThat(propriedades.enviarEventoDeTeste()).isFalse();
        assertThat(propriedades.intervaloDeRepeticao()).isEqualTo(Duration.ofMinutes(30));
        assertThat(propriedades.limitePorHora()).isEqualTo(10);
        assertThat(propriedades.limitePorDia()).isEqualTo(30);
    }

    @Test
    void textoDaConfiguracaoNaoMostraODsn() {
        var propriedades = new SentryProperties("https://chave@exemplo.test/1", "hml", "abc1234", "true", null, 10, 30);

        assertThat(propriedades.toString()).contains("ligado=true", "hml", "abc1234").doesNotContain("chave", "exemplo");
    }
}
