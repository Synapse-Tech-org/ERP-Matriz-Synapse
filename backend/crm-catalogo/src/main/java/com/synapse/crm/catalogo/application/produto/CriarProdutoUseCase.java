package com.synapse.crm.catalogo.application.produto;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.busca.EstadoDaBusca;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/** {@code POST /produtos}: sempre {@code origem = MANUAL}; evento {@code CRIADO}. */
@Service
public class CriarProdutoUseCase {

    private final ProdutoRepositorio produtos;
    private final ColunaRepositorio colunas;
    private final EstadoDaBusca busca;
    private final ApresentacaoDoProduto apresentacao;
    private final ContagemEmCache contagem;
    private final UsuarioContext usuario;

    public CriarProdutoUseCase(ProdutoRepositorio produtos, ColunaRepositorio colunas, EstadoDaBusca busca,
            ApresentacaoDoProduto apresentacao, ContagemEmCache contagem, UsuarioContext usuario) {
        this.produtos = produtos;
        this.colunas = colunas;
        this.busca = busca;
        this.apresentacao = apresentacao;
        this.contagem = contagem;
        this.usuario = usuario;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    @Transactional
    public ProdutoVisto executar(EntradaDoProduto entrada) {
        UUID ator = usuario.atual().id();
        int versaoBusca = busca.versaoAtual();
        List<ColunaDoProduto> todas = colunas.todas();
        DadosDoProduto dados = DadosDoProduto.preparar(entrada, todas, Map.of(), versaoBusca);
        ProdutoGravado criado = produtos.inserir(dados, ator);
        produtos.registrar(List.of(EventoDoProduto.manual(criado.id(), TipoDeEvento.CRIADO, ator, null)));
        contagem.invalidar();
        return apresentacao.ver(criado, todas);
    }
}
