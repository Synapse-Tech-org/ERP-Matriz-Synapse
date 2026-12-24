package com.synapse.crm.catalogo.application.produto;

import java.time.Clock;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;

import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import com.synapse.crm.catalogo.application.ProcessamentoDoCatalogo;

/**
 * Contagem do menu em memoria, por replica (desenho, secao 3.1): o contador e consultado a cada troca de aba e
 * um {@code count(*)} de 100 mil linhas nao precisa rodar a cada vez. Toda escrita desta replica invalida (tela,
 * acao em massa sincrona e cada lote do job, cada lote da importacao); a das outras aparece em ate
 * {@code contagem-em-cache}.
 */
@Component
public class ContagemEmCache {

    private record Guardada(ContagemDeProdutos contagem, Instant ate) {}

    private final AtomicReference<Guardada> guardada = new AtomicReference<>();
    private final ProcessamentoDoCatalogo processamento;
    private final Clock relogio;

    public ContagemEmCache(ProcessamentoDoCatalogo processamento, Clock relogio) {
        this.processamento = processamento;
        this.relogio = relogio;
    }

    public ContagemDeProdutos obter(Supplier<ContagemDeProdutos> contar) {
        Instant agora = relogio.instant();
        Guardada atual = guardada.get();
        if (atual != null && agora.isBefore(atual.ate())) {
            return atual.contagem();
        }
        ContagemDeProdutos nova = contar.get();
        guardada.set(new Guardada(nova, agora.plus(processamento.contagemEmCache())));
        return nova;
    }

    /**
     * Esquece a contagem agora e, dentro de transacao, de novo no fim dela: sem a segunda vez, uma leitura entre a
     * invalidacao e o commit guardaria o numero antigo por mais {@code contagem-em-cache}.
     */
    public void invalidar() {
        guardada.set(null);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCompletion(int status) {
                    guardada.set(null);
                }
            });
        }
    }
}
