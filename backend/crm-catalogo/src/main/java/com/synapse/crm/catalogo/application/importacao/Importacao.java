package com.synapse.crm.catalogo.application.importacao;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.ModoDeImportacao;
import com.synapse.crm.catalogo.domain.StatusDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.FonteDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao.DestinoDaColuna;

/**
 * Uma linha de {@code produto_importacao}. {@code nome_arquivo} fica fora de proposito: so o banco o guarda,
 * nenhum fluxo o le (nem log, nem resposta).
 *
 * @param cabecalho vazio ate a analise
 * @param mapeamento vazio ate a previa
 * @param total linhas de dados; {@code null} ate a primeira rodada do job
 */
public record Importacao(
        UUID id,
        StatusDaImportacao status,
        FonteDaImportacao fonte,
        String objeto,
        String aba,
        List<String> cabecalho,
        List<DestinoDaColuna> mapeamento,
        ModoDeImportacao modo,
        Integer total,
        int processadas,
        int criadas,
        int atualizadas,
        int recusadas,
        int linhaCheckpoint,
        boolean cancelamentoSolicitado,
        String erro,
        UUID criadoPor,
        Instant criadoEm,
        Instant iniciadaEm,
        Instant concluidaEm) {

    public Importacao {
        cabecalho = cabecalho == null ? List.of() : List.copyOf(cabecalho);
        mapeamento = mapeamento == null ? List.of() : List.copyOf(mapeamento);
    }

    public Optional<String> abaEscolhida() {
        return Optional.ofNullable(aba);
    }

    public boolean analisada() {
        return !cabecalho.isEmpty();
    }
}
