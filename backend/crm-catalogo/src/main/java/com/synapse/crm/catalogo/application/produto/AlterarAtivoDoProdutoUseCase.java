package com.synapse.crm.catalogo.application.produto;

import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/** {@code PATCH /produtos/{id}/ativo} {@code {"ativo","versao"}}: o interruptor da linha, com a mesma versao do PUT. */
@Service
public class AlterarAtivoDoProdutoUseCase {

    private final ProdutoRepositorio produtos;
    private final ProdutoExistente existente;
    private final ColunaRepositorio colunas;
    private final ApresentacaoDoProduto apresentacao;
    private final ContagemEmCache contagem;
    private final UsuarioContext usuario;

    AlterarAtivoDoProdutoUseCase(ProdutoRepositorio produtos, ProdutoExistente existente, ColunaRepositorio colunas,
            ApresentacaoDoProduto apresentacao, ContagemEmCache contagem, UsuarioContext usuario) {
        this.produtos = produtos;
        this.existente = existente;
        this.colunas = colunas;
        this.apresentacao = apresentacao;
        this.contagem = contagem;
        this.usuario = usuario;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    @Transactional
    public ProdutoVisto executar(UUID id, boolean ativo, Integer versao) {
        UUID ator = usuario.atual().id();
        List<ColunaDoProduto> todas = colunas.todas();
        ProdutoGravado antes = existente.exigir(id);
        existente.exigirVersao(antes, versao, todas);
        if (antes.ativo() == ativo) {
            return apresentacao.ver(antes, todas);
        }
        ProdutoGravado depois = produtos.definirAtivo(id, antes.versao(), ativo, ator)
                .orElseThrow(() -> existente.conflito(id, todas));
        produtos.registrar(List.of(EventoDoProduto.manual(id, TipoDeEvento.daAtivacao(ativo), ator,
                Map.of("ativo", Arrays.asList(antes.ativo(), ativo)))));
        contagem.invalidar();
        return apresentacao.ver(depois, todas);
    }
}
