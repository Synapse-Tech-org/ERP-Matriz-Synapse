package com.synapse.crm.catalogo.application.exportacao;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.synapse.crm.catalogo.application.produto.FiltroDeProdutos;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;

/**
 * Porta de {@code produto_exportacao}. Pool geral. Produtos e colunas exportados vem das portas da lista
 * ({@code ProdutoRepositorio}, {@code ColunaRepositorio}): o filtro e o mesmo da tela e da acao em massa.
 */
public interface ExportacoesRepositorio {

    /** Grava o filtro como foi pedido ({@link FiltroDeProdutos#comoMapa()}). */
    void criar(UUID id, FormatoDePlanilha formato, FiltroDeProdutos filtro, UUID criadoPor);

    Optional<Exportacao> buscar(UUID id);

    /** {@code PENDENTE} ou {@code PROCESSANDO} pedidas por {@code criadoPor}. */
    int emAndamentoDe(UUID criadoPor);

    /** {@code PENDENTE} ou {@code PROCESSANDO} com lease vencido, a mais antiga ({@code SKIP LOCKED}). */
    Optional<Exportacao> reivindicar(Instant agora, Instant leaseAte);

    void registrarTotal(UUID id, int total);

    void registrarProgresso(UUID id, int processadas, Instant leaseAte);

    void concluir(UUID id, String objeto, Instant agora);

    void falhar(UUID id, String erro, Instant agora);

    /** Adia a retomada (falha transitoria): o lease vence em {@code ate}. */
    void adiar(UUID id, Instant ate);

    /** Concluidas antes de {@code limite} que ainda tem arquivo. */
    List<Exportacao> expiradas(Instant limite, int maximo);

    /** Esquece o arquivo ({@code objeto = NULL}) depois de remove-lo do storage. */
    void esquecerArquivo(UUID id);
}
