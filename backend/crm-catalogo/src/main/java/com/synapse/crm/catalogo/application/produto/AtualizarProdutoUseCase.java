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

/**
 * {@code PUT /produtos/{id}}: substitui nome, codigo, valores e ativo, com concorrencia otimista — versao
 * diferente da gravada vira 409 com o item atual, para a tela oferecer "Recarregar" ou "Manter o meu".
 * Produto do ERP recusa mudanca de nome, codigo e colunas do ERP (422 {@code CAMPO_DO_ERP}).
 */
@Service
public class AtualizarProdutoUseCase {

    private final ProdutoRepositorio produtos;
    private final ProdutoExistente existente;
    private final ColunaRepositorio colunas;
    private final EstadoDaBusca busca;
    private final ApresentacaoDoProduto apresentacao;
    private final ContagemEmCache contagem;
    private final UsuarioContext usuario;

    AtualizarProdutoUseCase(ProdutoRepositorio produtos, ProdutoExistente existente, ColunaRepositorio colunas,
            EstadoDaBusca busca, ApresentacaoDoProduto apresentacao, ContagemEmCache contagem,
            UsuarioContext usuario) {
        this.produtos = produtos;
        this.existente = existente;
        this.colunas = colunas;
        this.busca = busca;
        this.apresentacao = apresentacao;
        this.contagem = contagem;
        this.usuario = usuario;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    @Transactional
    public ProdutoVisto executar(UUID id, EntradaDoProduto entrada) {
        UUID ator = usuario.atual().id();
        int versaoBusca = busca.versaoAtual();
        List<ColunaDoProduto> todas = colunas.todas();
        ProdutoGravado antes = existente.exigir(id);
        existente.exigirVersao(antes, entrada.versao(), todas);
        DadosDoProduto dados = DadosDoProduto.preparar(entrada, todas, antes.valores(), versaoBusca);
        AlteracoesDoProduto.exigirCamposDoErpIntactos(antes, dados, todas);
        Map<String, Object> alteracoes = AlteracoesDoProduto.entre(antes, dados);
        if (alteracoes.isEmpty()) {
            return apresentacao.ver(antes, todas);
        }
        ProdutoGravado depois = produtos.atualizar(id, antes.versao(), dados, ator)
                .orElseThrow(() -> existente.conflito(id, todas));
        produtos.registrar(List.of(EventoDoProduto.manual(id, tipo(alteracoes, dados), ator, alteracoes)));
        contagem.invalidar();
        return apresentacao.ver(depois, todas);
    }

    /** So o ativo mudou → ATIVADO/DESATIVADO; qualquer outro campo → ALTERADO. */
    private static TipoDeEvento tipo(Map<String, Object> alteracoes, DadosDoProduto dados) {
        return alteracoes.size() == 1 && alteracoes.containsKey("ativo")
                ? TipoDeEvento.daAtivacao(dados.ativo())
                : TipoDeEvento.ALTERADO;
    }
}
