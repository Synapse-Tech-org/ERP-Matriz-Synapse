package com.synapse.crm.catalogo.domain.planilha;

/**
 * De onde veio a planilha ({@code produto_importacao.fonte}, CHECK da V150). O Google Sheets e baixado como
 * CSV, entao so existem dois formatos de leitura.
 */
public enum FonteDaImportacao {
    XLSX,
    CSV,
    GOOGLE_SHEETS;

    /** Formato do arquivo guardado no storage. */
    public FormatoDePlanilha formato() {
        return this == XLSX ? FormatoDePlanilha.XLSX : FormatoDePlanilha.CSV;
    }
}
