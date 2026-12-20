package com.synapse.crm.catalogo.application.importacao;

import java.util.Map;
import java.util.UUID;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.StatusDaImportacao;

/** Busca comum dos passos que so valem antes de processar (analise, previa, processar). */
final class ImportacaoEditavel {

    private ImportacaoEditavel() {}

    static Importacao buscar(ImportacoesRepositorio importacoes, UUID id) {
        return importacoes.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
    }

    static Importacao exigirEditavel(ImportacoesRepositorio importacoes, UUID id) {
        Importacao importacao = buscar(importacoes, id);
        if (importacao.status() != StatusDaImportacao.ENVIADA && importacao.status() != StatusDaImportacao.ANALISADA) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA,
                    "Esta importação já foi iniciada ou encerrada. Envie a planilha de novo.", Map.of());
        }
        return importacao;
    }
}
