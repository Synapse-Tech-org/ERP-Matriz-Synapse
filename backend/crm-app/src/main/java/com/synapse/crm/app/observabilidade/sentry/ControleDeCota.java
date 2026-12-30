package com.synapse.crm.app.observabilidade.sentry;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.OptionalInt;

/**
 * Protege a cota do plano gratuito, dividida entre todos os clientes: o mesmo erro sai uma vez por intervalo e a
 * instancia inteira tem teto por hora e por dia (janelas moveis). Vive em memoria: reiniciar o processo zera a conta.
 */
class ControleDeCota {

    static final int MAXIMO_DE_ERROS_ACOMPANHADOS = 500;

    private static final Duration HORA = Duration.ofHours(1);
    private static final Duration DIA = Duration.ofDays(1);

    /** {@code ultimoEnvio} nulo: o erro so apareceu com o teto ja atingido. */
    private record Acompanhamento(Instant ultimoEnvio, int suprimidos) {
        static final Acompanhamento NOVO = new Acompanhamento(null, 0);

        Acompanhamento comMaisUmSuprimido() {
            return new Acompanhamento(ultimoEnvio, suprimidos + 1);
        }
    }

    private final Clock relogio;
    private final Duration intervaloDeRepeticao;
    private final int limitePorHora;
    private final int limitePorDia;
    private final Deque<Instant> enviosDoDia = new ArrayDeque<>();
    private final Map<String, Acompanhamento> porErro = new LinkedHashMap<>(16, 0.75f, true) {
        private static final long serialVersionUID = 1L;

        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Acompanhamento> maisAntigo) {
            return size() > MAXIMO_DE_ERROS_ACOMPANHADOS;
        }
    };

    ControleDeCota(Clock relogio, SentryProperties propriedades) {
        this.relogio = relogio;
        this.intervaloDeRepeticao = propriedades.intervaloDeRepeticao();
        this.limitePorHora = propriedades.limitePorHora();
        this.limitePorDia = propriedades.limitePorDia();
    }

    /** Quantas ocorrencias foram suprimidas desde o ultimo envio deste erro; vazio quando ele nao pode sair agora. */
    synchronized OptionalInt autorizar(String erro) {
        Instant agora = relogio.instant();
        Acompanhamento anterior = porErro.getOrDefault(erro, Acompanhamento.NOVO);
        if (repetidoCedoDemais(anterior, agora) || tetoAtingido(agora)) {
            porErro.put(erro, anterior.comMaisUmSuprimido());
            return OptionalInt.empty();
        }
        enviosDoDia.addLast(agora);
        porErro.put(erro, new Acompanhamento(agora, 0));
        return OptionalInt.of(anterior.suprimidos());
    }

    synchronized int errosAcompanhados() {
        return porErro.size();
    }

    private boolean repetidoCedoDemais(Acompanhamento anterior, Instant agora) {
        return anterior.ultimoEnvio() != null
                && agora.isBefore(anterior.ultimoEnvio().plus(intervaloDeRepeticao));
    }

    private boolean tetoAtingido(Instant agora) {
        Instant inicioDoDia = agora.minus(DIA);
        enviosDoDia.removeIf(envio -> !envio.isAfter(inicioDoDia));
        Instant inicioDaHora = agora.minus(HORA);
        long naUltimaHora = enviosDoDia.stream().filter(envio -> envio.isAfter(inicioDaHora)).count();
        return enviosDoDia.size() >= limitePorDia || naUltimaHora >= limitePorHora;
    }
}
