package com.synapse.crm.catalogo.domain.planilha;

/** Formato fisico de uma planilha lida ou escrita pelo catalogo ({@code produto_exportacao.formato}). */
public enum FormatoDePlanilha {
    XLSX("xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    CSV("csv", "text/csv");

    private final String extensao;
    private final String contentType;

    FormatoDePlanilha(String extensao, String contentType) {
        this.extensao = extensao;
        this.contentType = contentType;
    }

    public String extensao() {
        return extensao;
    }

    public String contentType() {
        return contentType;
    }
}
