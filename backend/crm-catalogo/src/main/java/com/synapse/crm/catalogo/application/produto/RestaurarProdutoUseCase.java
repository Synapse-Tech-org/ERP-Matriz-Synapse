package com.synapse.crm.catalogo.application.produto;

import java.util.List;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/**
 * {@code POST /produtos/{id}/restaurar}: desfaz a exclusao logica. Se outro produto passou a usar o mesmo
 * codigo no meio tempo, 409 {@code CODIGO_EM_USO} (o indice unico so vale entre nao excluidos).
 */
@Service
public class RestaurarProdutoUseCase {

    private final ProdutoRepositorio produtos;
    private final ColunaRepositorio colunas;
    private final ApresentacaoDoProduto apresentacao;
    private final ContagemEmCache contagem;
    private final UsuarioContext usuario;

    public RestaurarProdutoUseCase(ProdutoRepositorio produtos, ColunaRepositorio colunas,
            ApresentacaoDoProduto apresentacao, ContagemEmCache contagem, UsuarioContext usuario) {
        this.produtos = produtos;
        this.colunas = colunas;
        this.apresentacao = apresentacao;
        this.contagem = contagem;
        this.usuario = usuario;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    @Transactional
    public ProdutoVisto executar(UUID id) {
        UUID ator = usuario.atual().id();
        produtos.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
        if (produtos.restaurar(id, ator)) {
            produtos.registrar(List.of(EventoDoProduto.manual(id, TipoDeEvento.RESTAURADO, ator, null)));
            contagem.invalidar();
        }
        ProdutoGravado restaurado = produtos.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
        return apresentacao.ver(restaurado, colunas.todas());
    }
}
