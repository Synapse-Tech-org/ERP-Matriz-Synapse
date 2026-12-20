package com.synapse.crm.catalogo.application.foto;

import java.util.Map;
import java.util.Objects;

/**
 * Porta do processamento de imagem: confere o tipo real pelo conteudo, os limites de pixels e gera as variantes
 * sem ampliar e sem metadados (EXIF, ICC, XMP). Roda no {@code catalogoImagensExecutor}, nunca no scheduler.
 */
public interface GeradorDeMiniaturas {

    /**
     * @param original bytes do arquivo enviado, ja limitados ao tamanho maximo
     * @param tipoDeclarado o {@code Content-Type} que o navegador declarou no envio
     * @throws ImagemRecusadaException conteudo que nunca vai virar foto (falso, divergente, grande demais)
     */
    Miniaturas gerar(byte[] original, String tipoDeclarado);

    /**
     * @param variantes nome ({@code p}, {@code m}, {@code g}) → bytes codificados
     * @param contentType e {@code extensao} iguais para todas as variantes
     */
    record Miniaturas(int largura, int altura, String contentType, String extensao, Map<String, byte[]> variantes) {

        public Miniaturas {
            Objects.requireNonNull(contentType, "contentType");
            Objects.requireNonNull(extensao, "extensao");
            variantes = Map.copyOf(variantes);
        }
    }
}
