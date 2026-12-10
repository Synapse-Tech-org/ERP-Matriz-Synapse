package com.synapse.crm.equipe.application.telefonia;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class LimiteDeCredencialDoSoftphoneTest {

    private static final int POR_MINUTO = 10;

    private final RelogioManual relogio = new RelogioManual(Instant.parse("2026-12-08T12:00:00Z"));
    private final LimiteDeCredencialDoSoftphone limite = new LimiteDeCredencialDoSoftphone(configuracao(), relogio);

    @Test
    @DisplayName("10 pedidos na janela passam; o 11o e recusado com LIMITE_DE_REQUISICOES")
    void onzePedidosNaJanela() {
        UUID usuario = UUID.randomUUID();
        for (int i = 0; i < POR_MINUTO; i++) {
            limite.consumir(usuario);
        }

        assertThatThrownBy(() -> limite.consumir(usuario))
                .isInstanceOf(FalhaDaTelefonia.class)
                .satisfies(e -> assertThat(((FalhaDaTelefonia) e).motivo())
                        .isEqualTo(FalhaDaTelefonia.Motivo.LIMITE_DE_REQUISICOES));
    }

    @Test
    @DisplayName("a janela de um minuto reabre o limite")
    void janelaReabre() {
        UUID usuario = UUID.randomUUID();
        for (int i = 0; i < POR_MINUTO; i++) {
            limite.consumir(usuario);
        }

        relogio.avancar(Duration.ofMinutes(1));

        assertThatCode(() -> limite.consumir(usuario)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("o limite e por usuario: um esgotado nao bloqueia o outro")
    void porUsuario() {
        UUID esgotado = UUID.randomUUID();
        for (int i = 0; i < POR_MINUTO; i++) {
            limite.consumir(esgotado);
        }

        assertThatCode(() -> limite.consumir(UUID.randomUUID())).doesNotThrowAnyException();
    }

    private static ConfiguracaoDoSoftphone configuracao() {
        return new ConfiguracaoDoSoftphone() {
            @Override
            public Parametros parametros() {
                return new Parametros("wss://pabx.exemplo.test:7443", "", List.of(), MetodoDtmf.RFC2833, "");
            }

            @Override
            public int credenciaisPorMinuto() {
                return POR_MINUTO;
            }
        };
    }

    private static final class RelogioManual extends Clock {

        private Instant agora;

        RelogioManual(Instant inicio) {
            this.agora = inicio;
        }

        void avancar(Duration quanto) {
            agora = agora.plus(quanto);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zona) {
            return this;
        }

        @Override
        public Instant instant() {
            return agora;
        }
    }
}
