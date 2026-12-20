package com.synapse.crm.catalogo.application.produto;

import java.time.Clock;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Supplier;

import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.ProcessamentoDoCatalogo;

/**
 * Contagem do menu em memoria, por replica (desenho, secao 3.1): o contador e consultado a cada troca de aba e
 * um {@code count(*)} de 100 mil linhas nao precisa rodar a cada vez. Toda escrita desta replica invalida; a
 * das outras aparece em ate {@code contagem-em-cache}.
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

    public void invalidar() {
        guardada.set(null);
    }
}
