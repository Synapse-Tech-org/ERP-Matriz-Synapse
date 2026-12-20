package com.synapse.crm.catalogo.application.produto;

/** {@code GET /produtos/contagem}: nao excluidos e, deles, os ativos. */
public record ContagemDeProdutos(long total, long ativos) {}
