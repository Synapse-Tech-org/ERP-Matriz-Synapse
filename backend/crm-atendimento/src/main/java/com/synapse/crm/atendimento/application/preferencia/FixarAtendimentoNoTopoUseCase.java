package com.synapse.crm.atendimento.application.preferencia;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.atendimento.application.AtendimentoRepositorio;
import com.synapse.crm.atendimento.application.RecursoDeAtendimentoIndisponivelException;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Fixa ou desafixa o card no topo da lista do usuario autenticado. O limite vem de
 * {@code synapse.atendimento.fixados.limite} (padrao 3, como no WhatsApp); no limite, nada muda e o caso de uso
 * recusa com {@link LimiteDeFixadosAtingidoException}.
 */
@Service
public class FixarAtendimentoNoTopoUseCase {

    private final AtendimentoRepositorio atendimentos;
    private final PreferenciaDoAtendimentoRepositorio preferencias;
    private final UsuarioContext usuarioContext;
    private final Clock relogio;
    private final ApplicationEventPublisher eventos;
    private final int limite;

    public FixarAtendimentoNoTopoUseCase(
            AtendimentoRepositorio atendimentos,
            PreferenciaDoAtendimentoRepositorio preferencias,
            UsuarioContext usuarioContext,
            Clock relogio,
            ApplicationEventPublisher eventos,
            @Value("${synapse.atendimento.fixados.limite:3}") int limite) {
        if (limite < 1) {
            throw new IllegalArgumentException("synapse.atendimento.fixados.limite precisa ser >= 1: " + limite);
        }
        this.atendimentos = atendimentos;
        this.preferencias = preferencias;
        this.usuarioContext = usuarioContext;
        this.relogio = relogio;
        this.eventos = eventos;
        this.limite = limite;
    }

    @PreAuthorize("isAuthenticated()")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER)
    public void executar(UUID atendimentoId, boolean fixado) {
        UUID usuarioId = usuarioContext.atual().id();
        atendimentos.porId(atendimentoId)
                .orElseThrow(() -> new RecursoDeAtendimentoIndisponivelException("Atendimento", atendimentoId));
        Instant agora = Instant.now(relogio);
        if (fixado) {
            if (!preferencias.fixar(atendimentoId, usuarioId, agora, limite)) {
                throw new LimiteDeFixadosAtingidoException(limite);
            }
        } else {
            preferencias.desafixar(atendimentoId, usuarioId, agora);
        }
        eventos.publishEvent(new PreferenciaDoAtendimentoAlterada(usuarioId));
    }
}
