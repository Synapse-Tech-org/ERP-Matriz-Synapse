package com.synapse.crm.catalogo.application.produto;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Porta dos produtos (pool geral, JDBC). Toda escrita faz {@code versao = versao + 1, atualizado_em = now()}
 * e exige transacao aberta pelo caso de uso. Nao existe "listar tudo": a lista e sempre keyset e limitada.
 */
public interface ProdutoRepositorio {

    /**
     * Uma pagina keyset dos nao excluidos.
     *
     * @param apos {@code null} na primeira pagina
     * @param limite quantos ler (quem chama pede um a mais para saber se ha proxima)
     */
    List<ProdutoGravado> listar(CriterioDeProdutos criterio, OrdemDaLista ordem, CursorDaLista apos, int limite);

    /** Totais dos nao excluidos. */
    ContagemDeProdutos contar();

    /** Inclusive excluido (restaurar precisa ve-lo). */
    Optional<ProdutoGravado> buscar(UUID id);

    /** @throws com.synapse.crm.catalogo.application.FalhaDoCatalogo {@code CODIGO_EM_USO} */
    ProdutoGravado inserir(DadosDoProduto dados, UUID ator);

    /**
     * So grava se a versao bate e o produto nao esta excluido.
     *
     * @return vazio se a versao mudou (ou o produto sumiu) no meio
     * @throws com.synapse.crm.catalogo.application.FalhaDoCatalogo {@code CODIGO_EM_USO}
     */
    Optional<ProdutoGravado> atualizar(UUID id, int versao, DadosDoProduto dados, UUID ator);

    /** @return vazio se a versao mudou (ou o produto sumiu) no meio */
    Optional<ProdutoGravado> definirAtivo(UUID id, int versao, boolean ativo, UUID ator);

    /** Exclusao logica. @return {@code false} se ja estava excluido */
    boolean excluir(UUID id, UUID ator);

    /**
     * @return {@code false} se nao estava excluido
     * @throws com.synapse.crm.catalogo.application.FalhaDoCatalogo {@code CODIGO_EM_USO} se o codigo foi reusado
     */
    boolean restaurar(UUID id, UUID ator);

    void registrar(List<EventoDoProduto> eventos);

    /** Mais recentes primeiro. */
    List<EventoDoProduto> eventos(UUID produtoId, int limite);

    /** Ids nao excluidos que casam com o criterio, em ordem de {@code id}, depois de {@code apos}. */
    List<UUID> idsQueCasam(CriterioDeProdutos criterio, UUID apos, int limite);

    /** Quantos nao excluidos casam, contando no maximo ate {@code teto} (para decidir sincrono x job). */
    long contarQueCasam(CriterioDeProdutos criterio, long teto);
}
