package com.synapse.crm.catalogo.application.produto;

import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;

/** {@code GET /produtos/{id}}: excluido responde 404, como inexistente. */
@Service
public class ConsultarProdutoUseCase {

    private final ProdutoExistente existente;
    private final ColunaRepositorio colunas;
    private final ApresentacaoDoProduto apresentacao;

    ConsultarProdutoUseCase(ProdutoExistente existente, ColunaRepositorio colunas, ApresentacaoDoProduto apresentacao) {
        this.existente = existente;
        this.colunas = colunas;
        this.apresentacao = apresentacao;
    }

    @PreAuthorize(AcessoAoCatalogo.LER)
    @Transactional(readOnly = true)
    public ProdutoVisto executar(UUID id) {
        return apresentacao.ver(existente.exigir(id), colunas.todas());
    }
}
