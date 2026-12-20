package com.synapse.crm.catalogo.application.importacao;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.planilha.ProdutoExistente;

/**
 * Porta de gravacao de produtos em lote pela importacao (upsert JDBC no pool geral). Colunas, versao da busca e
 * eventos vem das mesmas portas da tela ({@code ColunaRepositorio}, {@code EstadoDaBusca},
 * {@code ProdutoRepositorio#registrar}); aqui fica so o que e proprio do lote.
 */
public interface ProdutosDaImportacao {

    /** Produtos nao excluidos por {@code upper(codigo)}. */
    Map<String, ProdutoExistente> existentesPorCodigo(Collection<String> codigosComparaveis);

    /**
     * {@code INSERT ... ON CONFLICT (importacao_id, importacao_linha) DO NOTHING}.
     *
     * @return os que de fato entraram (os outros ja tinham sido gravados por esta importacao)
     */
    List<ProdutoNovo> inserir(List<ProdutoNovo> produtos);

    void atualizar(List<ProdutoAlterado> produtos);

    record ProdutoNovo(UUID id, String nome, String nomeOrdem, String codigo, Map<String, Object> valores,
            String busca, int versaoBusca, UUID importacaoId, int linha, UUID criadoPor) {}

    record ProdutoAlterado(UUID id, String nome, String nomeOrdem, Map<String, Object> valores, String busca,
            int versaoBusca, UUID atualizadoPor) {}
}
