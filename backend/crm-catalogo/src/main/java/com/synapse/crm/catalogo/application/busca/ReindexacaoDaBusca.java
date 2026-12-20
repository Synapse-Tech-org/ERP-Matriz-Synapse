package com.synapse.crm.catalogo.application.busca;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Porta do job de reindexacao: le os produtos atrasados e grava so {@code busca} e {@code versao_busca}. */
public interface ReindexacaoDaBusca {

    /** Ate {@code limite} produtos com {@code versao_busca < versao}, travados ({@code SKIP LOCKED}). */
    List<Atrasado> atrasados(int versao, int limite);

    /** Nao mexe em {@code versao} nem {@code atualizado_em}: reindexar nao e editar (nao gera 409 nem sync). */
    void gravar(Map<UUID, String> buscas, int versao);

    record Atrasado(UUID id, String nome, String codigo, Map<String, Object> valores) {}
}
