package com.synapse.crm.catalogo.application.produto;

import java.time.Instant;
import java.util.Arrays;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.OrigemDoProduto;

/**
 * Uma linha do historico ({@code produto_evento}). {@code alteracoes} leva so o que mudou, campo a campo
 * ({@code {"preco":[10.5,12.0]}}) — nunca o produto inteiro.
 *
 * @param id {@code null} antes de gravar
 * @param criadoEm {@code null} antes de gravar
 */
public record EventoDoProduto(
        Long id,
        UUID produtoId,
        TipoDeEvento tipo,
        OrigemDoProduto origem,
        UUID atorId,
        UUID importacaoId,
        Map<String, Object> alteracoes,
        Instant criadoEm) {

    public EventoDoProduto {
        Objects.requireNonNull(produtoId, "produtoId");
        Objects.requireNonNull(tipo, "tipo");
        Objects.requireNonNull(origem, "origem");
        alteracoes = alteracoes == null || alteracoes.isEmpty() ? null : Map.copyOf(alteracoes);
    }

    /** Evento novo, de uma acao manual pela tela. */
    public static EventoDoProduto manual(UUID produtoId, TipoDeEvento tipo, UUID atorId, Map<String, Object> alteracoes) {
        return new EventoDoProduto(null, produtoId, tipo, OrigemDoProduto.MANUAL, atorId, null, alteracoes, null);
    }

    /** Evento novo de uma linha de planilha ({@code CRIADO} ou {@code ALTERADO}); ator = quem importou. */
    public static EventoDoProduto daImportacao(UUID produtoId, TipoDeEvento tipo, UUID atorId, UUID importacaoId,
            Map<String, ?> alteracoes) {
        return new EventoDoProduto(null, produtoId, tipo, OrigemDoProduto.IMPORTACAO, atorId, importacaoId,
                alteracoes == null ? null : Map.<String, Object>copyOf(alteracoes), null);
    }

    /**
     * Troca da foto principal: {@code {"foto":[anterior, nova]}}, so ids — nunca chave do storage.
     *
     * @param atorId {@code null} quando foi o job que concluiu a foto
     */
    public static EventoDoProduto daFoto(UUID produtoId, OrigemDoProduto origem, UUID atorId, UUID anterior,
            UUID nova) {
        return new EventoDoProduto(null, produtoId, TipoDeEvento.FOTO, origem, atorId, null,
                Map.of("foto", Arrays.asList(texto(anterior), texto(nova))), null);
    }

    private static String texto(UUID id) {
        return id == null ? null : id.toString();
    }
}
