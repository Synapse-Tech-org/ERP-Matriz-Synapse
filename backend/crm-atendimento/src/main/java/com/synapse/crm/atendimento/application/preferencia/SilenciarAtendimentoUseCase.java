package com.synapse.crm.atendimento.application.preferencia;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.atendimento.application.AtendimentoRepositorio;
import com.synapse.crm.atendimento.application.RecursoDeAtendimentoIndisponivelException;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Silencia (ate reativar) ou reativa as notificacoes de mensagem do cliente deste atendimento para o usuario
 * autenticado. O contador de nao lidas nao muda; avisos de trabalho (transferencia, convite, devolucao) continuam.
 */
@Service
public class SilenciarAtendimentoUseCase {

    private final AtendimentoRepositorio atendimentos;
    private final PreferenciaDoAtendimentoRepositorio preferencias;
    private final UsuarioContext usuarioContext;
    private final Clock relogio;
    private final ApplicationEventPublisher eventos;

    public SilenciarAtendimentoUseCase(
            AtendimentoRepositorio atendimentos,
            PreferenciaDoAtendimentoRepositorio preferencias,
            UsuarioContext usuarioContext,
            Clock relogio,
            ApplicationEventPublisher eventos) {
        this.atendimentos = atendimentos;
        this.preferencias = preferencias;
        this.usuarioContext = usuarioContext;
        this.relogio = relogio;
        this.eventos = eventos;
    }

    @PreAuthorize("isAuthenticated()")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER)
    public void executar(UUID atendimentoId, boolean silenciado) {
        UUID usuarioId = usuarioContext.atual().id();
        atendimentos.porId(atendimentoId)
                .orElseThrow(() -> new RecursoDeAtendimentoIndisponivelException("Atendimento", atendimentoId));
        preferencias.definirSilenciado(atendimentoId, usuarioId, silenciado, Instant.now(relogio));
        eventos.publishEvent(new PreferenciaDoAtendimentoAlterada(usuarioId));
    }
}
