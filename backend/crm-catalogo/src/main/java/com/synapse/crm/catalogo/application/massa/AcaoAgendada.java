package com.synapse.crm.catalogo.application.massa;

import java.time.Instant;
import java.util.UUID;

import com.synapse.crm.catalogo.application.produto.FiltroDeProdutos;

/**
 * Uma acao em massa grande demais para a requisicao, processada pelo job em lotes por keyset em {@code id}.
 *
 * @param cursor ultimo id processado; {@code null} antes do primeiro lote
 */
public record AcaoAgendada(
        UUID id,
        AcaoEmMassa acao,
        FiltroDeProdutos filtro,
        String status,
        UUID cursor,
        long total,
        int processadas,
        UUID criadoPor,
        Instant criadoEm,
        Instant concluidaEm) {

    public ProgressoDaAcaoEmMassa progresso() {
        return new ProgressoDaAcaoEmMassa(id, acao, status, total, processadas, criadoEm, concluidaEm);
    }

    /** {@code GET /acoes/{id}}. @param status PENDENTE, PROCESSANDO, CONCLUIDA ou FALHOU */
    public record ProgressoDaAcaoEmMassa(
            UUID id, AcaoEmMassa acao, String status, long total, int processadas, Instant criadoEm,
            Instant concluidaEm) {}
}
