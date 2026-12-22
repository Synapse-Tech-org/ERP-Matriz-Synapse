package com.synapse.crm.catalogo.application.produto;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;

/** Contador do menu: nao excluidos e ativos, com cache curto por replica ({@link ContagemEmCache}). */
@Service
public class ContarProdutosUseCase {

    private final ProdutoRepositorio produtos;
    private final ContagemEmCache cache;

    public ContarProdutosUseCase(ProdutoRepositorio produtos, ContagemEmCache cache) {
        this.produtos = produtos;
        this.cache = cache;
    }

    @PreAuthorize(AcessoAoCatalogo.LER)
    @Transactional(readOnly = true)
    public ContagemDeProdutos executar() {
        return cache.obter(produtos::contar);
    }
}
