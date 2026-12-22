package com.synapse.crm.catalogo.application.produto;

import java.util.List;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;

/** {@code GET /produtos/{id}/eventos?limite=20}: historico, mais recente primeiro. Vale tambem para excluido. */
@Service
public class ListarEventosDoProdutoUseCase {

    static final int PADRAO = 20;
    static final int MAXIMO = 100;

    private final ProdutoRepositorio produtos;

    public ListarEventosDoProdutoUseCase(ProdutoRepositorio produtos) {
        this.produtos = produtos;
    }

    @PreAuthorize(AcessoAoCatalogo.LER)
    @Transactional(readOnly = true)
    public List<EventoDoProduto> executar(UUID id, Integer limite) {
        int tamanho = limite == null ? PADRAO : limite;
        if (tamanho < 1 || tamanho > MAXIMO) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        produtos.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
        return produtos.eventos(id, tamanho);
    }
}
