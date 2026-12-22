package com.synapse.crm.catalogo.application.foto;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

/**
 * Chaves no storage de uma foto, sempre geradas pelo servidor (desenho, secao 3.4): o original em
 * {@code produtos/<produtoId>/<imagemId>/original} e cada variante em {@code .../<variante>.<extensao>}.
 */
public final class ChavesDaImagem {

    /** Extensoes que uma variante pode ter: WebP, ou JPEG quando o gravador nativo nao carrega. */
    private static final List<String> EXTENSOES = List.of("webp", "jpg");

    private ChavesDaImagem() {}

    public static String original(UUID produtoId, UUID imagemId) {
        return prefixo(produtoId, imagemId) + "original";
    }

    public static String variante(UUID produtoId, UUID imagemId, String variante, String extensao) {
        return prefixo(produtoId, imagemId) + variante + "." + extensao;
    }

    /**
     * Tudo que pode existir para a imagem, inclusive variantes gravadas por um job que caiu antes de concluir: a
     * remocao e idempotente, entao apagar chave inexistente custa so a chamada.
     */
    public static List<String> todas(UUID produtoId, UUID imagemId, Collection<String> variantes) {
        List<String> chaves = new ArrayList<>();
        chaves.add(original(produtoId, imagemId));
        for (String variante : variantes) {
            for (String extensao : EXTENSOES) {
                chaves.add(variante(produtoId, imagemId, variante, extensao));
            }
        }
        return List.copyOf(chaves);
    }

    private static String prefixo(UUID produtoId, UUID imagemId) {
        return "produtos/" + produtoId + "/" + imagemId + "/";
    }
}
