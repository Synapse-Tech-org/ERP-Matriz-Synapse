package com.synapse.crm.atendimento.infrastructure.tempo_real;

import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import jakarta.annotation.PreDestroy;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import com.synapse.crm.atendimento.application.preferencia.PreferenciaDoAtendimentoAlterada;

/**
 * E244: avisa as outras abas e aparelhos do mesmo usuario que uma marca pessoal de card mudou. Mesmo backplane
 * pessoal dos avisos existentes ({@link RelayDePresencaOperacional}); so invalidacao, sem id de atendimento nem marca.
 * Perder o aviso e tolerado: foco, reconexao e a revalidacao da lista recuperam o estado.
 */
@Component
class RelayDePreferenciaDoAtendimento {
    private static final Logger log = LoggerFactory.getLogger(RelayDePreferenciaDoAtendimento.class);
    static final String TIPO = "PREFERENCIA_ATENDIMENTO_ALTERADA";

    private final StringRedisTemplate redis;
    private final ObjectMapper json;
    private final ExecutorService executor;

    RelayDePreferenciaDoAtendimento(StringRedisTemplate redis, ObjectMapper json, TempoRealProperties propriedades) {
        this.redis = redis;
        this.json = json;
        executor = new ThreadPoolExecutor(1, 1, 0, TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<>(propriedades.filaMaxima()), r -> {
                    Thread t = new Thread(r, "relay-preferencia-atendimento");
                    t.setDaemon(true);
                    return t;
                }, new ThreadPoolExecutor.DiscardOldestPolicy());
    }

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void aoAlterar(PreferenciaDoAtendimentoAlterada evento) {
        // Sem Redis no thread da requisicao: a resposta do PUT/DELETE nao espera o aviso.
        executor.execute(() -> publicar(evento.usuarioId()));
    }

    private void publicar(UUID usuarioId) {
        try {
            var corpo = json.createObjectNode();
            corpo.put("usuarioId", usuarioId.toString());
            corpo.put("tipo", TIPO);
            corpo.put("eventoId", UUID.randomUUID().toString());
            corpo.putObject("dados");
            redis.convertAndSend(CanaisRedis.AVISO_USUARIO, corpo.toString());
        } catch (RuntimeException erro) {
            log.warn("Aviso de marca pessoal do card nao entregue; a revalidacao da lista recupera o estado.");
        }
    }

    @PreDestroy
    void encerrar() { executor.shutdownNow(); }
}
