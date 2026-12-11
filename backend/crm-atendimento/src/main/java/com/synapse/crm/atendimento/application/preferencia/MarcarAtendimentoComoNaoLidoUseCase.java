package com.synapse.crm.atendimento.application.preferencia;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.atendimento.application.AtendimentoRepositorio;
import com.synapse.crm.atendimento.application.MarcarAtendimentoComoLidoUseCase;
import com.synapse.crm.atendimento.application.RecursoDeAtendimentoIndisponivelException;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Liga ou desliga o ponto de nao lida do card para o usuario autenticado.
 *
 * <p>Ligar so grava a marca: {@code atendimento_leitura} e o historico de leitura nao mudam. Desligar e "marcar como
 * lida": exatamente a leitura do {@code POST /leitura} ({@link MarcarAtendimentoComoLidoUseCase}), que avanca a leitura
 * e limpa a marca. Diferente daquele endpoint, aqui um atendimento que o usuario nao alcanca e 404.
 */
@Service
public class MarcarAtendimentoComoNaoLidoUseCase {

    private final AtendimentoRepositorio atendimentos;
    private final PreferenciaDoAtendimentoRepositorio preferencias;
    private final MarcarAtendimentoComoLidoUseCase marcarComoLido;
    private final UsuarioContext usuarioContext;
    private final Clock relogio;
    private final ApplicationEventPublisher eventos;

    public MarcarAtendimentoComoNaoLidoUseCase(
            AtendimentoRepositorio atendimentos,
            PreferenciaDoAtendimentoRepositorio preferencias,
            MarcarAtendimentoComoLidoUseCase marcarComoLido,
            UsuarioContext usuarioContext,
            Clock relogio,
            ApplicationEventPublisher eventos) {
        this.atendimentos = atendimentos;
        this.preferencias = preferencias;
        this.marcarComoLido = marcarComoLido;
        this.usuarioContext = usuarioContext;
        this.relogio = relogio;
        this.eventos = eventos;
    }

    @PreAuthorize("isAuthenticated()")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER)
    public void executar(UUID atendimentoId, boolean marcada) {
        UUID usuarioId = usuarioContext.atual().id();
        atendimentos.porId(atendimentoId)
                .orElseThrow(() -> new RecursoDeAtendimentoIndisponivelException("Atendimento", atendimentoId));
        if (marcada) {
            preferencias.definirNaoLida(atendimentoId, usuarioId, true, Instant.now(relogio));
        } else {
            marcarComoLido.executar(atendimentoId);
        }
        eventos.publishEvent(new PreferenciaDoAtendimentoAlterada(usuarioId));
    }
}
