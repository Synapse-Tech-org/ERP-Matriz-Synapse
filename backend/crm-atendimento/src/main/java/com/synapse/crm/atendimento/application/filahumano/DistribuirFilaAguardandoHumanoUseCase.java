package com.synapse.crm.atendimento.application.filahumano;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.atendimento.application.AtendimentoParaAlteracao;
import com.synapse.crm.atendimento.application.AtendimentoRepositorio;
import com.synapse.crm.atendimento.application.TransferirAtendimentoDaAutomacaoUseCase;
import com.synapse.crm.atendimento.application.TransferirAtendimentoUseCase;
import com.synapse.crm.atendimento.domain.atendimento.Atendimento;
import com.synapse.crm.atendimento.domain.atendimento.StatusAtendimento;
import com.synapse.crm.atendimento.domain.filahumano.MotivoSaidaDaFila;
import com.synapse.crm.core.application.lead.LeadNoCaminhoDeMensagem;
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
    private final LeadNoCaminhoDeMensagem leads;
    private final TransferirAtendimentoDaAutomacaoUseCase distribuicao;
    private final TransferirAtendimentoUseCase transferir;
    private final Clock relogio;

    public DistribuirFilaAguardandoHumanoUseCase(
            FilaAguardandoHumanoRepositorio fila,
            AtendimentoRepositorio atendimentos,
            LeadNoCaminhoDeMensagem leads,
            TransferirAtendimentoDaAutomacaoUseCase distribuicao,
            TransferirAtendimentoUseCase transferir,
            Clock relogio) {
        this.fila = fila;
        this.atendimentos = atendimentos;
        this.leads = leads;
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
        return fila.proximoCandidato(
                        rodada.itensVistos(), rodada.setoresSemDestino(), rodada.semSetorSemDestino())
                .map(candidato -> processar(candidato, rodada));
    }

    private ItemProcessado processar(FilaAguardandoHumanoRepositorio.ItemDaFila candidato, RodadaDaFila rodada) {
        rodada.comecarItem(candidato);
        Instant agora = Instant.now(relogio);
        // Mesma ordem de locks de quem assume, transfere ou finaliza: lead, atendimento e so entao o item. Travar o
        // item antes faria a saida imediata dessas operacoes esperar a rodada que espera por elas.
        Atendimento atendimento = AtendimentoParaAlteracao.carregar(candidato.atendimentoId(), atendimentos, leads);
        Optional<FilaAguardandoHumanoRepositorio.ItemDaFila> travado = fila.travar(candidato.id());
        if (travado.isEmpty()) {
            return ItemProcessado.de(candidato, Desfecho.JA_TRATADO, null, agora);
        }
        FilaAguardandoHumanoRepositorio.ItemDaFila item = travado.get();

        if (!aguardaAtendente(atendimento)) {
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
        // Fecha como DISTRIBUIDO antes de transferir: a saida imediata da transferencia ja nao encontra item ativo e
        // nao o fecha de novo como ATENDIMENTO_MUDOU.
        fila.encerrar(item.id(), MotivoSaidaDaFila.DISTRIBUIDO, atendenteId, agora);
        transferir.executarPelaAutomacao(item.atendimentoId(), atendenteId);
        return ItemProcessado.de(item, Desfecho.DISTRIBUIDO, atendenteId, agora);
    }

    private static boolean aguardaAtendente(Atendimento atendimento) {
        return atendimento.status() == StatusAtendimento.EM_IA && atendimento.atendenteId() == null;
    }

    public enum Desfecho {
        DISTRIBUIDO,
        ATENDIMENTO_MUDOU,
        SEM_DESTINO,
        /** Saiu da fila entre escolher o item e travar: quem mudou o atendimento ja o fechou. */
        JA_TRATADO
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
