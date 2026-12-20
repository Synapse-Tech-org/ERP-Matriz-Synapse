package com.synapse.crm.catalogo.application.importacao;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.StatusDaImportacao;

/**
 * Passo 6 (secao 5.1): antes de processar cancela na hora; durante, o job para no fim do lote corrente e o que
 * ja foi gravado fica. Encerrada: nada muda (idempotente). Cancelada aqui (antes de processar), o arquivo enviado sai
 * do storage na hora — durante o processamento quem remove e o job, ao encerrar. Storage fora: 503, e repetir o
 * cancelamento tenta remover de novo (remocao idempotente).
 */
@Service
public class CancelarImportacaoUseCase {

    private final ImportacoesRepositorio importacoes;
    private final ConsultarImportacaoUseCase consulta;
    private final ArmazenamentoDoCatalogo armazenamento;
    private final Clock relogio;

    public CancelarImportacaoUseCase(ImportacoesRepositorio importacoes, ConsultarImportacaoUseCase consulta,
            ArmazenamentoDoCatalogo armazenamento, Clock relogio) {
        this.importacoes = importacoes;
        this.armazenamento = armazenamento;
        this.consulta = consulta;
        this.relogio = relogio;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    public ConsultarImportacaoUseCase.Progresso executar(UUID id) {
        importacoes.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
        importacoes.solicitarCancelamento(id, Instant.now(relogio));
        Importacao depois = importacoes.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
        if (depois.status() == StatusDaImportacao.CANCELADA) {
            armazenamento.remover(depois.objeto());
        }
        return consulta.progresso(depois);
    }
}
