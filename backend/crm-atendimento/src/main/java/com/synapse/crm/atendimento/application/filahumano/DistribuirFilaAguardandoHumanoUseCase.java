package com.synapse.crm.atendimento.application.filahumano;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.atendimento.application.AtendimentoRepositorio;
import com.synapse.crm.atendimento.application.TransferirAtendimentoDaAutomacaoUseCase;
import com.synapse.crm.atendimento.application.TransferirAtendimentoUseCase;
import com.synapse.crm.atendimento.domain.filahumano.MotivoSaidaDaFila;
import com.synapse.crm.equipe.domain.disponibilidade.AtendenteDisponivelParaIa;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Trata <b>um</b> item da fila, em uma transacao propria: a falha de um nao desfaz os outros, e a escolha do destino
 * e refeita a cada um para a carga e a sequencia se recalcularem.
 *
 * <p>Nao ha dupla transferencia: o lock de distribuicao (o mesmo do endpoint) serializa rodadas e chamadas do n8n, o
 * item e lido com {@code FOR UPDATE SKIP LOCKED}, e a transferencia canonica recusa o que ja nao esta na IA.
 */
@Service
public class DistribuirFilaAguardandoHumanoUseCase {

    private final FilaAguardandoHumanoRepositorio fila;
    private final AtendimentoRepositorio atendimentos;
    private final TransferirAtendimentoDaAutomacaoUseCase distribuicao;
    private final TransferirAtendimentoUseCase transferir;
    private final Clock relogio;

    public DistribuirFilaAguardandoHumanoUseCase(
            FilaAguardandoHumanoRepositorio fila,
            AtendimentoRepositorio atendimentos,
            TransferirAtendimentoDaAutomacaoUseCase distribuicao,
            TransferirAtendimentoUseCase transferir,
            Clock relogio) {
        this.fila = fila;
        this.atendimentos = atendimentos;
        this.distribuicao = distribuicao;
        this.transferir = transferir;
        this.relogio = relogio;
    }

    /** @return vazio quando nao sobrou item a tratar nesta rodada */
    @PreAuthorize("hasRole('SERVICO')")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER)
    public Optional<ItemProcessado> processarProximo(RodadaDaFila rodada) {
        rodada.esquecerItemAtual();
        atendimentos.bloquearDistribuicaoDaAutomacao();
        return fila.proximoParaProcessar(
                        rodada.itensVistos(), rodada.setoresSemDestino(), rodada.semSetorSemDestino())
                .map(item -> processar(item, rodada));
    }

    private ItemProcessado processar(FilaAguardandoHumanoRepositorio.ItemDaFila item, RodadaDaFila rodada) {
        rodada.comecarItem(item);
        Instant agora = Instant.now(relogio);
        if (!continuaAguardandoNaIa(item.atendimentoId())) {
            fila.encerrar(item.id(), MotivoSaidaDaFila.ATENDIMENTO_MUDOU, null, agora);
            return ItemProcessado.de(item, Desfecho.ATENDIMENTO_MUDOU, null, agora);
        }

        Optional<AtendenteDisponivelParaIa> destino =
                distribuicao.escolherDestino(item.atendimentoId(), item.setorId());
        if (destino.isEmpty()) {
            rodada.pularSetorDoItemAtual();
            return ItemProcessado.de(item, Desfecho.SEM_DESTINO, null, agora);
        }

        UUID atendenteId = destino.get().usuarioId();
        transferir.executarPelaAutomacao(item.atendimentoId(), atendenteId);
        fila.encerrar(item.id(), MotivoSaidaDaFila.DISTRIBUIDO, atendenteId, agora);
        return ItemProcessado.de(item, Desfecho.DISTRIBUIDO, atendenteId, agora);
    }

    private boolean continuaAguardandoNaIa(UUID atendimentoId) {
        return atendimentos.situacaoParaDiagnostico(atendimentoId)
                .filter(AtendimentoRepositorio.SituacaoParaDiagnostico::aguardandoNaIa)
                .isPresent();
    }

    public enum Desfecho {
        DISTRIBUIDO,
        ATENDIMENTO_MUDOU,
        SEM_DESTINO
    }

    /** So ids e tempo de espera: e o que vai para o log, sem dado de cliente. */
    public record ItemProcessado(
            Desfecho desfecho, UUID atendimentoId, UUID setorId, UUID atendenteId, Duration espera) {

        private static ItemProcessado de(
                FilaAguardandoHumanoRepositorio.ItemDaFila item, Desfecho desfecho, UUID atendenteId, Instant agora) {
            return new ItemProcessado(
                    desfecho,
                    item.atendimentoId(),
                    item.setorId(),
                    atendenteId,
                    Duration.between(item.entrouEm(), agora));
        }
    }
}
