package com.synapse.crm.catalogo.application.busca;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

/**
 * Etiqueta fraca ({@code W/"..."}) do estado do catalogo: muda quando qualquer produto ou coluna muda. E o
 * {@code versaoCatalogo} das respostas internas; o {@code ETag} da sincronizacao acrescenta o pedido
 * ({@code desde}, {@code limite}), para que o 304 so valha para a mesma pagina.
 */
public final class VersaoDoCatalogo {

    private static final int CARACTERES = 20;

    private VersaoDoCatalogo() {}

    public static String de(ConsultasDaIa.EstadoDoCatalogo estado, String... pedido) {
        StringBuilder texto = new StringBuilder()
                .append(estado.ultimaAlteracao()).append('|')
                .append(estado.produtos()).append('|')
                .append(estado.ultimaColuna());
        for (String parte : pedido) {
            texto.append('|').append(parte);
        }
        return "W/\"" + resumo(texto.toString()) + "\"";
    }

    private static String resumo(String texto) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(texto.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash).substring(0, CARACTERES);
        } catch (NoSuchAlgorithmException impossivel) {
            throw new IllegalStateException("SHA-256 ausente na JVM", impossivel);
        }
    }
}
