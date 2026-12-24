package com.synapse.crm.atendimento.application.preferencia;

import java.util.List;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.sharedkernel.identidade.UsuarioContext;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Ids dos atendimentos que o usuario autenticado silenciou. O ouvinte de notificacoes vive no layout (todas as
 * paginas), entao nao pode depender da lista de Atendimentos estar carregada para saber o que nao deve tocar.
 */
@Service
public class ListarAtendimentosSilenciadosUseCase {

    private final PreferenciaDoAtendimentoRepositorio preferencias;
    private final UsuarioContext usuarioContext;

    public ListarAtendimentosSilenciadosUseCase(
            PreferenciaDoAtendimentoRepositorio preferencias, UsuarioContext usuarioContext) {
        this.preferencias = preferencias;
        this.usuarioContext = usuarioContext;
    }

    @PreAuthorize("isAuthenticated()")
    @Transactional(transactionManager = Pools.CHAT_TRANSACTION_MANAGER, readOnly = true)
    public List<UUID> executar() {
        return preferencias.silenciados(usuarioContext.atual().id());
    }
}
