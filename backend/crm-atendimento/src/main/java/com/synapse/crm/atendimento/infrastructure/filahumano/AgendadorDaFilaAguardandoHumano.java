package com.synapse.crm.atendimento.infrastructure.filahumano;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import jakarta.annotation.PreDestroy;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import com.synapse.crm.atendimento.application.filahumano.DistribuirFilaAguardandoHumanoUseCase;
import com.synapse.crm.atendimento.application.filahumano.DistribuirFilaAguardandoHumanoUseCase.ItemProcessado;
import com.synapse.crm.atendimento.application.filahumano.LeituraDaFilaAguardandoHumano;
import com.synapse.crm.atendimento.application.filahumano.LogDaFila;
import com.synapse.crm.atendimento.application.filahumano.RodadaDaFila;
import com.synapse.crm.equipe.application.disponibilidade.SetorDeDistribuicaoInvalidoException;
import com.synapse.crm.equipe.domain.usuario.PresencaDoUsuarioAlterada;
import com.synapse.crm.sharedkernel.identidade.ContextoDeServico;

/**
 * Dispara as rodadas da fila "aguardando humano": pelo relogio (ficar elegivel pode nao gerar evento nenhum, como o
 * fim de uma pausa de gestao) e, para nao esperar o proximo tique, quando a presenca de alguem muda.
 *
 * <p>So agenda, isola a falha de cada item e registra. A transacao mora em
 * {@link DistribuirFilaAguardandoHumanoUseCase}, chamado pelo proxy do Spring.
 */
@Component
public class AgendadorDaFilaAguardandoHumano {

    static final String MARCADOR = LogDaFila.MARCADOR;

    private static final Logger log = LoggerFactory.getLogger(AgendadorDaFilaAguardandoHumano.class);

    private final DistribuirFilaAguardandoHumanoUseCase distribuir;
    private final LeituraDaFilaAguardandoHumano fila;
    private final int limitePorRodada;
    private final ExecutorService acelerador;

    public AgendadorDaFilaAguardandoHumano(
            DistribuirFilaAguardandoHumanoUseCase distribuir,
            LeituraDaFilaAguardandoHumano fila,
            @Value("${synapse.atendimento.fila-aguardando-humano.limite-por-rodada:50}") int limitePorRodada) {
        if (limitePorRodada < 1) {
            throw new IllegalArgumentException(
                    "synapse.atendimento.fila-aguardando-humano.limite-por-rodada precisa ser >= 1: " + limitePorRodada);
        }
        this.distribuir = distribuir;
        this.fila = fila;
        this.limitePorRodada = limitePorRodada;
        // Uma rodada em andamento e no maximo uma esperando: ela le o estado atual, entao as demais sao redundantes.
        this.acelerador = new ThreadPoolExecutor(1, 1, 0, TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<>(1), tarefa -> {
                    Thread thread = new Thread(tarefa, "fila-aguardando-humano");
                    thread.setDaemon(true);
                    return thread;
                }, new ThreadPoolExecutor.DiscardPolicy());
    }

    /** 2 minutos: o padrao sugerido pela Femina (decisao pendente). Quem fica online antes disso aciona a rodada. */
    @Scheduled(fixedDelayString = "${synapse.atendimento.fila-aguardando-humano.intervalo-ms:120000}")
    public void distribuirPendentes() {
        if (!fila.habilitada()) {
            return;
        }
        ContextoDeServico.executarComo("fila-aguardando-humano", this::rodada);
    }

    /** Depois do commit e em outra thread: nada daqui atrasa nem desfaz a mudanca de presenca. */
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    void aoMudarPresenca(PresencaDoUsuarioAlterada evento) {
        acelerador.execute(this::distribuirSemPropagarFalha);
    }

    private void distribuirSemPropagarFalha() {
        try {
            distribuirPendentes();
        } catch (RuntimeException erro) {
            log.warn("{} rodada apos mudanca de presenca falhou: tipoErro={}", MARCADOR, erro.getClass().getSimpleName());
        }
    }

    private void rodada() {
        RodadaDaFila rodada = new RodadaDaFila();
        for (int tratados = 0; tratados < limitePorRodada; tratados++) {
            try {
                var processado = distribuir.processarProximo(rodada);
                if (processado.isEmpty()) {
                    return;
                }
                registrar(processado.get());
            } catch (SetorDeDistribuicaoInvalidoException erro) {
                registrarFalha(rodada, erro.motivo().name());
                rodada.pularSetorDoItemAtual();
            } catch (RuntimeException erro) {
                registrarFalha(rodada, erro.getClass().getSimpleName());
                if (rodada.itemAtual().isEmpty()) {
                    // Falhou antes de escolher um item (banco fora): insistir so repetiria o erro.
                    return;
                }
            }
        }
    }

    private static void registrar(ItemProcessado item) {
        long esperaSegundos = item.espera().toSeconds();
        switch (item.desfecho()) {
            case DISTRIBUIDO -> log.info("{} distribuido atendimentoId={} atendenteId={} setorId={} esperaSegundos={}",
                    MARCADOR, item.atendimentoId(), item.atendenteId(), item.setorId(), esperaSegundos);
            case ATENDIMENTO_MUDOU -> log.info("{} saiu motivo=ATENDIMENTO_MUDOU atendimentoId={} esperaSegundos={}",
                    MARCADOR, item.atendimentoId(), esperaSegundos);
            case SEM_DESTINO -> log.info("{} rodada sem destino atendimentoId={} setorId={} esperaSegundos={}",
                    MARCADOR, item.atendimentoId(), item.setorId(), esperaSegundos);
            case JA_TRATADO -> log.debug("{} item ja tratado por quem mudou o atendimento atendimentoId={}",
                    MARCADOR, item.atendimentoId());
        }
    }

    private static void registrarFalha(RodadaDaFila rodada, String causa) {
        var item = rodada.itemAtual();
        log.warn("{} item nao distribuido atendimentoId={} setorId={} causa={}",
                MARCADOR,
                item.map(i -> i.atendimentoId().toString()).orElse("-"),
                item.map(i -> String.valueOf(i.setorId())).orElse("-"),
                causa);
    }

    @PreDestroy
    void encerrar() {
        acelerador.shutdownNow();
    }
}
