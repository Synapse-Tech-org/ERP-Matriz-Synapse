package com.synapse.crm.catalogo.application;

/**
 * As tres expressoes de {@code @PreAuthorize} do catalogo (desenho, secao 1), num lugar so: ler exige
 * {@code automacao.ver}; escrever (produtos, colunas, acoes em massa) exige {@code automacao.produtos}; o
 * contrato interno e os jobs rodam como SERVICO, sem capacidade (comando ja aceito nao e revalidado).
 */
public final class AcessoAoCatalogo {

    private static final String GESTAO = "hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR')";

    public static final String LER = GESTAO + " and @capacidades.permite('automacao.ver')";
    public static final String ESCREVER = GESTAO + " and @capacidades.permite('automacao.produtos')";
    public static final String SERVICO = "hasRole('SERVICO')";

    private AcessoAoCatalogo() {}
}
