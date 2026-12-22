package com.synapse.crm.catalogo.application.produto;

import java.util.List;
import java.util.Set;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;

/**
 * Lista keyset (desenho, secao 3.1): le {@code limite + 1} para saber se ha proxima pagina, sem {@code OFFSET}
 * nem {@code COUNT(*)}.
 */
@Service
public class ListarProdutosUseCase {

    private final ProdutoRepositorio produtos;
    private final ColunaRepositorio colunas;
    private final ApresentacaoDoProduto apresentacao;
    private final LimitesDoCatalogo limites;

    public ListarProdutosUseCase(ProdutoRepositorio produtos, ColunaRepositorio colunas,
            ApresentacaoDoProduto apresentacao, LimitesDoCatalogo limites) {
        this.produtos = produtos;
        this.colunas = colunas;
        this.apresentacao = apresentacao;
        this.limites = limites;
    }

    /**
     * @param cursor {@code proximoCursor} da pagina anterior; {@code null} na primeira
     * @param limite {@code null} = padrao da instancia
     */
    @PreAuthorize(AcessoAoCatalogo.LER)
    @Transactional(readOnly = true)
    public PaginaDeProdutos executar(FiltroDeProdutos filtro, OrdemDaLista ordem, String cursor, Integer limite) {
        int tamanho = tamanho(limite);
        CursorDaLista apos = cursor == null || cursor.isBlank() ? null : CursorDaLista.decodificar(cursor, ordem);
        List<ColunaDoProduto> todas = colunas.todas();
        List<ProdutoGravado> lidos = produtos.listar(filtro.resolver(todas), ordem, apos, tamanho + 1);
        boolean haMais = lidos.size() > tamanho;
        List<ProdutoGravado> pagina = haMais ? lidos.subList(0, tamanho) : lidos;
        Set<String> visiveis = ApresentacaoDoProduto.chavesVisiveis(todas);
        String proximo = haMais ? CursorDaLista.apos(ordem, pagina.getLast()).codificar() : null;
        return new PaginaDeProdutos(pagina.stream().map(p -> apresentacao.ver(p, visiveis)).toList(), proximo);
    }

    private int tamanho(Integer limite) {
        if (limite == null) {
            return limites.lista().padrao();
        }
        if (!limites.lista().aceita(limite)) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        return limite;
    }
}
