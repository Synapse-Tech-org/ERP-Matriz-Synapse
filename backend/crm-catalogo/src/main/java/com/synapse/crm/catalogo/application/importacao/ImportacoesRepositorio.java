package com.synapse.crm.catalogo.application.importacao;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.ModoDeImportacao;
import com.synapse.crm.catalogo.domain.StatusDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.FonteDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao.DestinoDaColuna;

/** Porta de {@code produto_importacao} e {@code produto_importacao_recusa}. Pool geral, sem RLS (dado da instancia). */
public interface ImportacoesRepositorio {

    void criar(UUID id, FonteDaImportacao fonte, String nomeArquivo, String objeto, UUID criadoPor);

    Optional<Importacao> buscar(UUID id);

    /** {@code ENVIADA} ou {@code ANALISADA} de {@code criadoPor}. */
    int abertasDe(UUID criadoPor);

    /** A {@code PROCESSANDO}, se houver (no maximo uma, pelo indice unico parcial). */
    Optional<Importacao> ativa();

    /** Guarda aba e cabecalho e volta para {@code ENVIADA} (mapeamento anterior deixa de valer). */
    void registrarAnalise(UUID id, String aba, List<String> cabecalho);

    /** Guarda mapeamento e modo; status {@code ANALISADA}. */
    void registrarMapeamento(UUID id, List<DestinoDaColuna> mapeamento, ModoDeImportacao modo);

    /**
     * {@code ANALISADA} → {@code PROCESSANDO}.
     *
     * @return {@code false} se nao estava {@code ANALISADA}
     * @throws com.synapse.crm.catalogo.application.FalhaDoCatalogo {@code IMPORTACAO_EM_ANDAMENTO} se ja existe outra
     *     {@code PROCESSANDO}
     */
    boolean iniciar(UUID id, Instant agora);

    /**
     * {@code ENVIADA}/{@code ANALISADA} → {@code CANCELADA} na hora; {@code PROCESSANDO} → marca o pedido, o job
     * para no fim do lote. Encerrada: nada muda.
     */
    void solicitarCancelamento(UUID id, Instant agora);

    /** Reivindica a {@code PROCESSANDO} sem lease valido ({@code FOR UPDATE SKIP LOCKED}) e grava o novo lease. */
    Optional<Importacao> reivindicar(Instant agora, Instant leaseAte);

    void renovarLease(UUID id, Instant leaseAte);

    void definirTotal(UUID id, int total);

    /**
     * Avanca o checkpoint e soma os contadores, so se o checkpoint ainda for o esperado e a importacao seguir
     * {@code PROCESSANDO}: se outra replica avancou (lease vencido), a transacao do lote tem de ser desfeita.
     *
     * @return {@code false} quando a condicao falhou
     */
    boolean avancar(UUID id, int checkpointEsperado, int novoCheckpoint, Contadores soma, Instant agora);

    /** Le de novo o pedido de cancelamento (entre lotes). */
    boolean cancelamentoSolicitado(UUID id);

    void encerrar(UUID id, StatusDaImportacao status, String erro, Instant agora);

    /** @return quantas recusas eram novas ({@code ON CONFLICT DO NOTHING}) */
    int registrarRecusas(UUID id, List<Recusa> recusas);

    /** Recusas por linha, a partir de {@code aposLinha} (exclusivo), em ordem. */
    List<Recusa> recusas(UUID id, int aposLinha, int limite);

    // ---- retencao (revisao de seguranca) ---------------------------------------------------------

    /** {@code ENVIADA}/{@code ANALISADA} criadas antes de {@code limite}, as mais antigas primeiro. */
    List<Importacao> abertasCriadasAntesDe(Instant limite, int maximo);

    /**
     * {@code ENVIADA}/{@code ANALISADA} → {@code CANCELADA} com {@code erro}.
     *
     * @return {@code false} se ja tinha saido desses status (ex.: comecou a processar)
     */
    boolean expirar(UUID id, String erro, Instant agora);

    /** Apaga as recusas de importacoes encerradas ({@code CONCLUIDA}, {@code CANCELADA}, {@code FALHOU}) antes de {@code limite}. */
    int apagarRecusasEncerradasAntesDe(Instant limite);

    /** Soma de linhas processadas, criadas, atualizadas e recusadas num lote. */
    record Contadores(int processadas, int criadas, int atualizadas, int recusadas) {}

    /**
     * @param motivo texto legivel (sem conteudo de celula), ate 300 caracteres
     * @param celulas a linha como veio do arquivo — so para o {@code recusadas.csv}
     */
    record Recusa(int linha, String motivo, List<String> celulas) {

        public Recusa {
            celulas = List.copyOf(celulas);
        }
    }
}
