package com.synapse.crm.catalogo.application.importacao;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.planilha.ProdutoExistente;

/**
 * Porta de gravacao de produtos em lote pela importacao (upsert JDBC no pool geral). Independente do CRUD da
 * tela de proposito (desenho, secao 10): a integracao das frentes pode unificar as consultas de colunas.
 */
public interface ProdutosDaImportacao {

    /** Todas as colunas do catalogo, ativas ou nao, na ordem da tela. */
    List<ColunaDoProduto> colunas();

    /** {@code catalogo_estado.versao_busca}: gravada em cada produto escrito, para a reindexacao nao repetir. */
    int versaoDaBusca();

    /** Produtos nao excluidos por {@code upper(codigo)}. */
    Map<String, ProdutoExistente> existentesPorCodigo(Collection<String> codigosComparaveis);

    /**
     * {@code INSERT ... ON CONFLICT (importacao_id, importacao_linha) DO NOTHING}.
     *
     * @return os que de fato entraram (os outros ja tinham sido gravados por esta importacao)
     */
    List<ProdutoNovo> inserir(List<ProdutoNovo> produtos);

    void atualizar(List<ProdutoAlterado> produtos);

    void registrarEventos(List<EventoDeImportacao> eventos);

    record ProdutoNovo(UUID id, String nome, String nomeOrdem, String codigo, Map<String, Object> valores,
            String busca, int versaoBusca, UUID importacaoId, int linha, UUID criadoPor) {}

    record ProdutoAlterado(UUID id, String nome, String nomeOrdem, Map<String, Object> valores, String busca,
            int versaoBusca, UUID atualizadoPor) {}

    /**
     * @param tipo {@code CRIADO} ou {@code ALTERADO}
     * @param alteracoes chave → {@code [antes, depois]}; nulo em {@code CRIADO}
     */
    record EventoDeImportacao(UUID produtoId, String tipo, UUID atorId, UUID importacaoId,
            Map<String, List<Object>> alteracoes) {}
}
