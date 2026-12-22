package com.synapse.crm.catalogo.application.importacao;

import java.time.Clock;
import java.time.Instant;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FlagDoCatalogo;
import com.synapse.crm.catalogo.application.ProtecoesDoCatalogo;

/**
 * Retencao das importacoes (revisao de seguranca da E258), uma rodada do agendador:
 *
 * <ul>
 *   <li>{@code ENVIADA}/{@code ANALISADA} criada ha mais de {@code importacao-aberta-expira-em} vira
 *       {@code CANCELADA} ("Importação expirada") e perde o arquivo do storage;
 *   <li>recusas de importacao encerrada ha mais de {@code recusas-mantidas} sao apagadas (guardam as celulas da
 *       planilha).
 * </ul>
 *
 * <p>Marca antes de remover: se a pessoa comecar a processar no mesmo instante, o {@code UPDATE} condicional
 * perde e o arquivo fica. Se a remocao falhar depois de marcar, o objeto fica orfao (log, sem pilha).
 */
@Service
public class LimparImportacoesUseCase {

    static final String ERRO_EXPIRADA = "Importação expirada";
    private static final int EXPIRADAS_POR_RODADA = 50;
    private static final Logger log = LoggerFactory.getLogger(LimparImportacoesUseCase.class);

    private final ImportacoesRepositorio importacoes;
    private final ArmazenamentoDoCatalogo armazenamento;
    private final FlagDoCatalogo flag;
    private final ProtecoesDoCatalogo protecoes;
    private final Clock relogio;

    public LimparImportacoesUseCase(ImportacoesRepositorio importacoes, ArmazenamentoDoCatalogo armazenamento,
            FlagDoCatalogo flag, ProtecoesDoCatalogo protecoes, Clock relogio) {
        this.importacoes = importacoes;
        this.armazenamento = armazenamento;
        this.flag = flag;
        this.protecoes = protecoes;
        this.relogio = relogio;
    }

    /** @return importacoes expiradas nesta rodada */
    @PreAuthorize(AcessoAoCatalogo.SERVICO)
    public int executar() {
        if (!flag.ligada()) {
            return 0;
        }
        Instant agora = Instant.now(relogio);
        int expiradas = expirarAbertas(agora);
        int recusas = importacoes.apagarRecusasEncerradasAntesDe(agora.minus(protecoes.recusasMantidas()));
        if (expiradas > 0 || recusas > 0) {
            log.info("Limpeza das importacoes do catalogo: expiradas={}, recusasApagadas={}", expiradas, recusas);
        }
        return expiradas;
    }

    private int expirarAbertas(Instant agora) {
        Instant limite = agora.minus(protecoes.importacaoAbertaExpiraEm());
        int expiradas = 0;
        for (Importacao aberta : importacoes.abertasCriadasAntesDe(limite, EXPIRADAS_POR_RODADA)) {
            if (importacoes.expirar(aberta.id(), ERRO_EXPIRADA, agora)) {
                removerArquivo(aberta);
                expiradas++;
            }
        }
        return expiradas;
    }

    private void removerArquivo(Importacao importacao) {
        try {
            armazenamento.remover(importacao.objeto());
        } catch (RuntimeException e) {
            log.warn("Arquivo da importacao expirada nao removido: importacaoId={}, tipoErro={}", importacao.id(),
                    e.getClass().getSimpleName());
        }
    }
}
