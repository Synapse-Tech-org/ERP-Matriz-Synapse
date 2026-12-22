package com.synapse.crm.catalogo.application;

import java.net.URI;
import java.time.Duration;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

/**
 * Assina a URL de leitura de uma miniatura. Foto e enfeite da lista e da resposta da IA: storage fora do ar
 * (ou ainda sem adaptador nesta instancia) devolve vazio, nunca derruba a consulta.
 *
 * <p>O adaptador vem por {@link ObjectProvider} de proposito: o MinIO do catalogo e da frente B, e enquanto
 * ele nao existir o contexto precisa subir sem o bean.
 */
@Component
public class UrlsDeFoto {

    private static final Logger log = LoggerFactory.getLogger(UrlsDeFoto.class);

    private final ObjectProvider<ArmazenamentoDoCatalogo> armazenamento;
    private final LimitesDoCatalogo limites;

    public UrlsDeFoto(ObjectProvider<ArmazenamentoDoCatalogo> armazenamento, LimitesDoCatalogo limites) {
        this.armazenamento = armazenamento;
        this.limites = limites;
    }

    /** Variante {@code p}, validade da tela (5 min). */
    public Optional<URI> paraTela(String chave) {
        return assinar(chave, limites.urlDeLeitura().tela());
    }

    /** Variante {@code g}, validade da IA (1 h). */
    public Optional<URI> paraIa(String chave) {
        return assinar(chave, limites.urlDeLeitura().ia());
    }

    private Optional<URI> assinar(String chave, Duration validade) {
        if (chave == null || chave.isBlank()) {
            return Optional.empty();
        }
        ArmazenamentoDoCatalogo adaptador = armazenamento.getIfAvailable();
        if (adaptador == null) {
            return Optional.empty();
        }
        try {
            return Optional.of(adaptador.urlDeLeitura(chave, validade, Optional.empty()));
        } catch (FalhaDoCatalogo falha) {
            log.warn("Miniatura do catalogo sem URL: motivo={}", falha.motivo());
            return Optional.empty();
        }
    }
}
