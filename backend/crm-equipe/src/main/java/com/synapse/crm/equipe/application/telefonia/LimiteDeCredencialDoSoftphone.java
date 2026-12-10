package com.synapse.crm.equipe.application.telefonia;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import org.springframework.stereotype.Component;

import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia.Motivo;

/**
 * Quantas vezes um usuario pode pedir a propria credencial SIP por minuto. Contador em memoria, por no, com
 * janela que comeca no primeiro pedido: o unico limite distribuido do projeto ({@code LimiteDistribuidoDoBanco})
 * e especifico do Banco de Arquivos e depende do Redis, e a telefonia nao deve parar se o Redis cair. Com N
 * replicas o teto efetivo e N vezes o configurado, o que ainda corta abuso e loop do navegador.
 */
@Component
public class LimiteDeCredencialDoSoftphone {

    private static final Duration JANELA = Duration.ofMinutes(1);

    private final ConfiguracaoDoSoftphone configuracao;
    private final Clock relogio;
    private final ConcurrentHashMap<UUID, Janela> janelas = new ConcurrentHashMap<>();

    public LimiteDeCredencialDoSoftphone(ConfiguracaoDoSoftphone configuracao, Clock relogio) {
        this.configuracao = configuracao;
        this.relogio = relogio;
    }

    public void consumir(UUID usuarioId) {
        Instant agora = relogio.instant();
        Janela atual = janelas.compute(usuarioId, (id, anterior) -> anterior == null || anterior.encerrada(agora)
                ? new Janela(agora, 1)
                : anterior.mais1());
        if (atual.usados() > configuracao.credenciaisPorMinuto()) {
            throw new FalhaDaTelefonia(Motivo.LIMITE_DE_REQUISICOES);
        }
    }

    private record Janela(Instant inicio, int usados) {

        boolean encerrada(Instant agora) {
            return !agora.isBefore(inicio.plus(JANELA));
        }

        Janela mais1() {
            return new Janela(inicio, usados + 1);
        }
    }
}
