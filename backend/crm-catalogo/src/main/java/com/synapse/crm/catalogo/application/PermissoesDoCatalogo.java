package com.synapse.crm.catalogo.application;

/** @param podeEditar {@code automacao.produtos} concedida: sem ela a aba Produtos e so leitura */
public record PermissoesDoCatalogo(boolean podeEditar) {}
