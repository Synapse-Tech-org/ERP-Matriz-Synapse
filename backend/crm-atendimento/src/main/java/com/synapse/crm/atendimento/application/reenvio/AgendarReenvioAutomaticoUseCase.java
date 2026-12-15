package com.synapse.crm.atendimento.application.reenvio;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.atendimento.application.MensagemRepositorio.StatusDeEntregaAplicado;
import com.synapse.crm.atendimento.domain.mensagem.MotivosDeFalhaDeEntrega;
import com.synapse.crm.atendimento.domain.mensagem.StatusEntrega;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * E251: a Z-API aceita o envio e depois recusa com "Phone number does not exist" de forma intermitente; uma
 * nova tentativa minutos depois costuma entregar. Este caso de uso decide e agenda <b>uma</b> nova tentativa
 * da mesma mensagem (mesma bolha, mesmo historico) e registra o diagnostico.
 *
 * <p>Roda na transacao do callback que aplicou a falha, sem I/O externo: o envio em si e da outbox, quando
 * a linha agendada vencer. Nao ha timer em memoria — o atraso e a {@code proxima_tentativa_em} da linha.
 *
 * <p>Limite aceito e coberto por teste: se o callback de falha chegar antes da correlacao da mensagem, o
 * status fica guardado sem o codigo do motivo e e aplicado depois como falha generica; nesse caso nao ha
 * reenvio automatico (a atendente ainda tem o botao "Reenviar").
 */
@Service
public class AgendarReenvioAutomaticoUseCase {

    /** Marcador fixo e greppavel do diagnostico: nunca leva telefone, texto ou id do fornecedor. */
    static final String MARCADOR = "[ZAPI_NUMERO_NAO_ENCONTRADO]";

    private static final Logger log = LoggerFactory.getLogger(AgendarReenvioAutomaticoUseCase.class);

    private final ReenvioAutomaticoRepositorio repositorio;
    private final Clock relogio;
    private final Duration atraso;
    private final Duration janelaMaxima;

    public AgendarReenvioAutomaticoUseCase(
            ReenvioAutomaticoRepositorio repositorio,
            Clock relogio,
            @Value("${synapse.canal.z-api.reenvio-numero-nao-encontrado.segundos:90}") long atrasoEmSegundos,
            @Value("${synapse.canal.z-api.reenvio-numero-nao-encontrado.janela-segundos:600}") long janelaEmSegundos) {
        this.repositorio = repositorio;
        this.relogio = relogio;
        this.atraso = Duration.ofSeconds(Math.max(0, atrasoEmSegundos));
        this.janelaMaxima = Duration.ofSeconds(Math.max(0, janelaEmSegundos));
    }

    /**
     * @param aplicado o status que acabou de ser gravado na mensagem
     * @param motivoDaFalha codigo da falha observada agora, ou {@code null} (status antecipado, sem motivo)
     * @return {@code true} quando a falha virou uma tentativa agendada: a mensagem esta {@code PENDENTE} de novo
     */
    @PreAuthorize("hasRole('SERVICO')")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER)
    public boolean executar(StatusDeEntregaAplicado aplicado, String motivoDaFalha) {
        if (aplicado.aposReenvioAutomatico()) {
            diagnosticar(aplicado.mensagemId(), "automatica", resultadoDaSegundaTentativa(aplicado.status()));
            return false;
        }
        if (aplicado.status() != StatusEntrega.FALHOU
                || !MotivosDeFalhaDeEntrega.NUMERO_NAO_ENCONTRADO_NO_WHATSAPP.equals(motivoDaFalha)) {
            return false;
        }
        if (atraso.isZero()) {
            diagnosticar(aplicado.mensagemId(), "original", "desligado");
            return false;
        }
        return repositorio.bloquearParaReenvio(aplicado.mensagemId())
                .map(this::avaliarEAgendar)
                .orElseGet(() -> {
                    diagnosticar(aplicado.mensagemId(), "original", "mensagem_nao_encontrada");
                    return false;
                });
    }

    private boolean avaliarEAgendar(MensagemParaReenvio mensagem) {
        Instant agora = Instant.now(relogio);
        DecisaoDeReenvio decisao = PoliticaDeReenvioAutomatico.avaliar(mensagem, agora, janelaMaxima);
        if (decisao != DecisaoDeReenvio.AGENDAR) {
            diagnosticar(mensagem.mensagemId(), "original", decisao.name().toLowerCase(Locale.ROOT));
            return false;
        }
        boolean agendada = repositorio.agendar(mensagem, agora, atraso);
        diagnosticar(mensagem.mensagemId(), "original", agendada ? "reenvio_agendado" : "reenvio_ja_agendado");
        return agendada;
    }

    private static String resultadoDaSegundaTentativa(StatusEntrega status) {
        return status == StatusEntrega.FALHOU ? "falha_final" : status.name().toLowerCase(Locale.ROOT);
    }

    private void diagnosticar(UUID mensagemId, String tentativa, String resultado) {
        log.info("{} mensagemId={} tentativa={} resultado={}", MARCADOR, mensagemId, tentativa, resultado);
    }
}
