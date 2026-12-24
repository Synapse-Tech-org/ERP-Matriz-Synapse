package com.synapse.crm.catalogo.application;

import java.time.Duration;
import java.util.Objects;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Parametros de processamento da frente A ({@code synapse.catalogo.processamento.*}). Como em
 * {@link LimitesDoCatalogo}, nenhum padrao em codigo: faltou no YAML, o boot falha.
 *
 * @param lote linhas por transacao nos jobs (acao em massa, reindexacao)
 * @param lease quanto tempo um no segura a acao em massa antes de outro poder retoma-la
 * @param contagemEmCache validade da contagem do menu, por replica
 * @param candidatosDaIa teto de candidatos ranqueados na segunda fase da busca da IA (qualquer termo)
 */
@ConfigurationProperties("synapse.catalogo.processamento")
public record ProcessamentoDoCatalogo(int lote, Duration lease, Duration contagemEmCache, int candidatosDaIa) {

    public ProcessamentoDoCatalogo {
        positivo("lote", lote);
        positivo("candidatos-da-ia", candidatosDaIa);
        Objects.requireNonNull(lease, "synapse.catalogo.processamento.lease ausente no application.yml");
        Objects.requireNonNull(contagemEmCache,
                "synapse.catalogo.processamento.contagem-em-cache ausente no application.yml");
    }

    private static void positivo(String nome, int valor) {
        if (valor <= 0) {
            throw new IllegalStateException("synapse.catalogo.processamento." + nome + " precisa ser maior que zero");
        }
    }
}
