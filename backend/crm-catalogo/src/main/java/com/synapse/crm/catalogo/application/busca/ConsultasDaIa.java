package com.synapse.crm.catalogo.application.busca;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Porta das leituras do contrato interno: busca ranqueada e sincronizacao incremental. So leitura. */
public interface ConsultasDaIa {

    /**
     * Candidatos ativos ranqueados (desenho, secao 4.1).
     *
     * @param todosOsTermos {@code true}: todos os termos presentes (fase 1); {@code false}: qualquer um
     * @param teto maximo de candidatos ranqueados (so na fase de qualquer termo)
     */
    List<Candidato> buscar(List<String> termos, String pergunta, boolean todosOsTermos, Collection<UUID> excluir,
            int teto, int limite);

    /**
     * Produtos com {@code (atualizado_em, id)} depois de {@code (desde, apos)}, em ordem.
     *
     * @param soAtivos retrato: so ativos nao excluidos; incremental: todos, inclusive lapides
     */
    List<Alterado> alterados(Instant desde, UUID apos, boolean soAtivos, int limite);

    /** {@code max(produto.atualizado_em)}, {@code count(*)} e {@code max(produto_coluna.atualizado_em)}. */
    EstadoDoCatalogo estado();

    /** @param miniatura chave da variante {@code g}; {@code null} sem foto pronta */
    record Candidato(UUID id, String nome, String codigo, Map<String, Object> valores, String miniatura,
            double relevancia) {}

    /** @param miniatura chave da variante {@code g}; {@code null} sem foto pronta */
    record Alterado(UUID id, String nome, String codigo, Map<String, Object> valores, boolean ativo,
            boolean excluido, String miniatura, Instant atualizadoEm) {}

    /** @param agora relogio do banco, para o primeiro cursor incremental */
    record EstadoDoCatalogo(Instant ultimaAlteracao, long produtos, Instant ultimaColuna, Instant agora) {}
}
