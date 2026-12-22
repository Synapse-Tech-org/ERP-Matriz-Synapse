package com.synapse.crm.catalogo.application.massa;

import java.time.Duration;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.synapse.crm.catalogo.application.produto.FiltroDeProdutos;

/** Porta de {@code produto_acao_em_massa} e da aplicacao da acao nos produtos. */
public interface AcaoEmMassaRepositorio {

    /**
     * Aplica a acao nos ids nao excluidos que ainda nao estao no estado pedido ({@code versao + 1},
     * {@code atualizado_em = now()}).
     *
     * @return so os ids que mudaram — sao eles que ganham evento
     */
    List<UUID> aplicar(AcaoEmMassa acao, Collection<UUID> ids, UUID ator);

    UUID agendar(AcaoEmMassa acao, FiltroDeProdutos filtro, long total, UUID ator);

    Optional<AcaoAgendada> buscar(UUID id);

    /** A mais antiga pendente ou com lease vencido, ja marcada {@code PROCESSANDO} com lease novo. */
    Optional<AcaoAgendada> reivindicar(Duration lease);

    /** Grava o progresso; {@code concluida} fecha a acao, senao solta o lease para a proxima rodada. */
    void avancar(UUID id, UUID cursor, int processadas, boolean concluida);

    void falhar(UUID id);
}
