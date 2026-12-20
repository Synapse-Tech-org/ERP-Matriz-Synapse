package com.synapse.crm.catalogo.application.produto;

import java.net.URI;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.OrigemDoProduto;

/**
 * Um produto como a tela o recebe (desenho, secao 3.1): so os valores das colunas ativas, a miniatura ja
 * assinada e nada de {@code busca}, eventos ou chaves do storage.
 *
 * @param foto {@code null} sem imagem principal
 */
public record ProdutoVisto(
        UUID id,
        String nome,
        String codigo,
        Map<String, Object> valores,
        boolean ativo,
        OrigemDoProduto origem,
        int versao,
        FotoDoProduto foto,
        Instant atualizadoEm) {

    /** @param miniaturaUrl {@code null} se o storage nao assinou agora */
    public record FotoDoProduto(URI miniaturaUrl, String status) {

        public static final String PRONTA = "PRONTA";
    }
}
