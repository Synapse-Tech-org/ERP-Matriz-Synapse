package com.synapse.crm.catalogo.application.massa;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.produto.ContagemEmCache;
import com.synapse.crm.catalogo.application.produto.EventoDoProduto;
import com.synapse.crm.catalogo.application.produto.ProdutoRepositorio;

/** Aplica a acao num lote de ids e registra um evento por produto que mudou — igual na via sincrona e no job. */
@Component
class AplicacaoDaAcao {

    private final AcaoEmMassaRepositorio acoes;
    private final ProdutoRepositorio produtos;
    private final ContagemEmCache contagem;

    AplicacaoDaAcao(AcaoEmMassaRepositorio acoes, ProdutoRepositorio produtos, ContagemEmCache contagem) {
        this.acoes = acoes;
        this.produtos = produtos;
        this.contagem = contagem;
    }

    /** Exige transacao de quem chama. @return quantos produtos mudaram */
    int aplicar(AcaoEmMassa acao, Collection<UUID> ids, UUID ator) {
        if (ids.isEmpty()) {
            return 0;
        }
        List<UUID> mudaram = acoes.aplicar(acao, ids, ator);
        produtos.registrar(mudaram.stream()
                .map(id -> EventoDoProduto.manual(id, acao.evento(), ator, null))
                .toList());
        contagem.invalidar();
        return mudaram.size();
    }
}
