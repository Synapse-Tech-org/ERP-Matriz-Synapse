package com.synapse.crm.catalogo.application.importacao;

import java.util.List;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.StatusDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.FonteDaImportacao;

/** @param abas abas do {@code .xlsx}, na ordem; vazia para CSV e Google Sheets */
public record ImportacaoCriada(UUID id, StatusDaImportacao status, FonteDaImportacao fonte, List<String> abas) {

    public ImportacaoCriada {
        abas = List.copyOf(abas);
    }
}
