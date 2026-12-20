package com.synapse.crm.catalogo.application.importacao;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;

/**
 * Passo 6 (secao 5.1): antes de processar cancela na hora; durante, o job para no fim do lote corrente e o que
 * ja foi gravado fica. Encerrada: nada muda (idempotente).
 */
@Service
public class CancelarImportacaoUseCase {

    private final ImportacoesRepositorio importacoes;
    private final ConsultarImportacaoUseCase consulta;
    private final Clock relogio;

    public CancelarImportacaoUseCase(ImportacoesRepositorio importacoes, ConsultarImportacaoUseCase consulta,
            Clock relogio) {
        this.importacoes = importacoes;
        this.consulta = consulta;
        this.relogio = relogio;
    }

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.produtos')")
    public ConsultarImportacaoUseCase.Progresso executar(UUID id) {
        importacoes.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
        importacoes.solicitarCancelamento(id, Instant.now(relogio));
        return consulta.progresso(importacoes.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO)));
    }
}
