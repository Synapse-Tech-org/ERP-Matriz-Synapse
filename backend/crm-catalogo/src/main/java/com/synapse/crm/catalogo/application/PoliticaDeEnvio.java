package com.synapse.crm.catalogo.application;

import java.net.URI;
import java.time.Instant;
import java.util.Map;
import java.util.Objects;

/**
 * POST pre-assinado para o navegador enviar um arquivo direto ao storage: {@code multipart/form-data} com
 * todos os {@code campos} e, por ultimo, o {@code file}. A politica fixa a chave, o {@code Content-Type} e o
 * tamanho maximo — o storage recusa o que fugir dela.
 */
public record PoliticaDeEnvio(URI url, Map<String, String> campos, Instant expiraEm) {

    public PoliticaDeEnvio {
        Objects.requireNonNull(url, "url");
        Objects.requireNonNull(expiraEm, "expiraEm");
        campos = Map.copyOf(campos);
    }
}
