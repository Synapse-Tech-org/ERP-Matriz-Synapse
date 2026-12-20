package com.synapse.crm.catalogo.application.exportacao;

import java.time.Instant;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;

/**
 * Uma linha de {@code produto_exportacao}.
 *
 * @param status {@code PENDENTE}, {@code PROCESSANDO}, {@code CONCLUIDA} ou {@code FALHOU} (CHECK da V150)
 * @param objeto chave do arquivo pronto; {@code null} antes de concluir e depois de expirar
 */
public record Exportacao(UUID id, FormatoDePlanilha formato, String status, FiltroDaExportacao filtro,
        String objeto, Integer total, int processadas, String erro, UUID criadoPor, Instant criadoEm,
        Instant concluidaEm) {

    public static final String PENDENTE = "PENDENTE";
    public static final String PROCESSANDO = "PROCESSANDO";
    public static final String CONCLUIDA = "CONCLUIDA";
    public static final String FALHOU = "FALHOU";
}
