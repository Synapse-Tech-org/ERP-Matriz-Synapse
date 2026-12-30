package com.synapse.crm.app.observabilidade.sentry;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.OptionalInt;

import org.junit.jupiter.api.Test;

class ControleDeCotaTest {

    private final RelogioDeTeste relogio = new RelogioDeTeste();

    @Test
    void repetidoSaiUmaVezPorIntervaloComAContagemDosSuprimidos() {
        ControleDeCota cota = cota(10, 30);

        assertThat(cota.autorizar("a")).isEqualTo(OptionalInt.of(0));
        for (int i = 0; i < 99; i++) {
            assertThat(cota.autorizar("a")).isEmpty();
        }
        relogio.avancar(Duration.ofMinutes(29));
        assertThat(cota.autorizar("a")).isEmpty();
        relogio.avancar(Duration.ofMinutes(1));

        assertThat(cota.autorizar("a")).isEqualTo(OptionalInt.of(100));
    }

    @Test
    void tetoPorHoraValeParaErrosDiferentesELiberaQuandoAJanelaPassa() {
        ControleDeCota cota = cota(10, 30);
        for (int i = 0; i < 10; i++) {
            assertThat(cota.autorizar("erro-" + i)).isPresent();
        }

        assertThat(cota.autorizar("erro-10")).isEmpty();
        relogio.avancar(Duration.ofHours(1));

        assertThat(cota.autorizar("erro-10")).isEqualTo(OptionalInt.of(1));
    }

    @Test
    void tetoPorDiaValeMesmoComATaxaPorHoraRespeitada() {
        ControleDeCota cota = cota(10, 30);
        int enviados = 0;
        for (int i = 0; i < 230; i++) {
            enviados += cota.autorizar("erro-" + i).isPresent() ? 1 : 0;
            relogio.avancar(Duration.ofMinutes(6));
        }

        assertThat(enviados).isEqualTo(30);
        relogio.avancar(Duration.ofDays(1));
        assertThat(cota.autorizar("outro")).isPresent();
    }

    @Test
    void mapaDeControleTemTamanhoMaximo() {
        ControleDeCota cota = cota(10, 30);

        for (int i = 0; i < 5_000; i++) {
            cota.autorizar("erro-" + i);
        }

        assertThat(cota.errosAcompanhados()).isEqualTo(ControleDeCota.MAXIMO_DE_ERROS_ACOMPANHADOS);
    }

    private ControleDeCota cota(int porHora, int porDia) {
        return new ControleDeCota(relogio,
                new SentryProperties("", "teste", "abc1234", "", Duration.ofMinutes(30), porHora, porDia));
    }
}
