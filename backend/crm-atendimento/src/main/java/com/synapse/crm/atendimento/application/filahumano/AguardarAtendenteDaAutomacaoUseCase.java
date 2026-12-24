package com.synapse.crm.atendimento.application.filahumano;

import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.atendimento.application.AtendimentoParaAlteracao;
import com.synapse.crm.atendimento.application.AtendimentoRepositorio;
import com.synapse.crm.atendimento.application.RecursoDeAtendimentoIndisponivelException;
import com.synapse.crm.atendimento.application.TransferirAtendimentoDaAutomacaoUseCase;
import com.synapse.crm.atendimento.application.TransferirAtendimentoUseCase;
import com.synapse.crm.atendimento.domain.atendimento.Atendimento;
import com.synapse.crm.atendimento.domain.atendimento.StatusAtendimento;
import com.synapse.crm.atendimento.domain.filahumano.MotivoSaidaDaFila;
import com.synapse.crm.core.application.lead.LeadNoCaminhoDeMensagem;
import com.synapse.crm.equipe.domain.disponibilidade.AtendenteDisponivelParaIa;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * {@code POST /internal/v1/atendimentos/{id}/aguardar-atendente}: a Automacao chama quando o
 * {@code transferir-proximo-humano} devolveu 409 {@code SEM_ATENDENTE_ONLINE}. O CRM guarda o atendimento na fila e
 * tenta a transferencia de novo (a rodada); a Automacao nao faz retry.
 *
 * <p>Antes de enfileirar tenta o rodizio uma vez, dentro do mesmo lock de distribuicao: se alguem ficou online entre
 * o 409 e esta chamada, transfere na hora. A escolha e a mesma do {@code transferir-proximo-humano} (vinculado
 * elegivel, depois rodizio), entao quem esta fora do rodizio, como a cirurgia, nunca recebe por aqui.
 */
@Service
public class AguardarAtendenteDaAutomacaoUseCase {

    private final FilaAguardandoHumanoRepositorio fila;
    private final AtendimentoRepositorio atendimentos;
    private final LeadNoCaminhoDeMensagem leads;
    private final TransferirAtendimentoDaAutomacaoUseCase distribuicao;
    private final TransferirAtendimentoUseCase transferir;
    private final Clock relogio;

    public AguardarAtendenteDaAutomacaoUseCase(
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

    /** Chave desligada: recusa antes de qualquer escrita. Nao e transacional de proposito: le a chave pelo pool geral. */
    @PreAuthorize("hasRole('SERVICO')")
    public void exigirHabilitada() {
        if (!fila.habilitada()) {
            throw new FilaAguardandoAtendenteDesabilitadaException();
        }
    }

    /** 404 antes da reserva da Idempotency-Key: a tabela de idempotencia tem FK para o atendimento. */
    @PreAuthorize("hasRole('SERVICO')")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER)
    public void exigirExistente(UUID atendimentoId) {
        if (atendimentos.situacaoParaDiagnostico(atendimentoId).isEmpty()) {
            throw new RecursoDeAtendimentoIndisponivelException("atendimento", atendimentoId);
        }
    }

    @PreAuthorize("hasRole('SERVICO')")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER)
    public AguardarAtendenteResposta executar(UUID atendimentoId, UUID setorId) {
        atendimentos.bloquearDistribuicaoDaAutomacao();
        // Lead e atendimento travados na ordem canonica: quem assume ou finaliza ao mesmo tempo espera aqui, e a saida
        // imediata dele ja encontra (ou nao) o item que vamos gravar.
        Atendimento atendimento = AtendimentoParaAlteracao.carregar(atendimentoId, atendimentos, leads);
        if (atendimento.status() != StatusAtendimento.EM_IA || atendimento.atendenteId() != null) {
            throw new AtendimentoNaoAguardaException(
                    atendimentoId, atendimento.status().name(), atendimento.atendenteId() != null);
        }

        Optional<AtendenteDisponivelParaIa> destino = distribuicao.escolherDestino(atendimentoId, setorId);
        Instant agora = Instant.now(relogio);
        if (destino.isPresent()) {
            return transferirAgora(atendimentoId, destino.get().usuarioId(), agora);
        }
        FilaAguardandoHumanoRepositorio.Entrada entrada = fila.entrar(atendimentoId, setorId, agora);
        if (entrada.primeiraVez()) {
            LogDaFila.entrou(atendimentoId, setorId);
        }
        return AguardarAtendenteResposta.aguardando(atendimentoId, entrada, distribuicao.dentroDoExpediente());
    }

    /** Quem ja esperava e achou destino aqui sai como DISTRIBUIDO, nao como "mudou": a fila foi quem entregou. */
    private AguardarAtendenteResposta transferirAgora(UUID atendimentoId, UUID atendenteId, Instant agora) {
        fila.encerrarAtivoDoAtendimento(atendimentoId, MotivoSaidaDaFila.DISTRIBUIDO, atendenteId, agora);
        return AguardarAtendenteResposta.transferido(
                transferir.executarPelaAutomacao(atendimentoId, atendenteId), distribuicao.dentroDoExpediente());
    }
}
