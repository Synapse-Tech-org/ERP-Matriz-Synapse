package com.synapse.crm.app.inbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyBoolean;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

import com.synapse.crm.atendimento.application.painel.CartaoAtendimento;
import com.synapse.crm.atendimento.application.painel.ListarAtendimentosVisiveisUseCase;
import com.synapse.crm.atendimento.application.painel.VisaoAtendimento;
import com.synapse.crm.atendimento.domain.atendimento.StatusAtendimento;
import com.synapse.crm.automacaoconfig.application.featureflag.FeatureService;
import com.synapse.crm.equipe.application.chat.ListarConversasChatUseCase;
import com.synapse.crm.sharedkernel.identidade.PapelUsuario;
import com.synapse.crm.sharedkernel.identidade.UsuarioAutenticado;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;
import com.synapse.crm.sharedkernel.permissao.VerificadorDeCapacidades;

/** E244: a inbox so prioriza os fixados com o layout V2 ligado; sem ele, chama exatamente o que chamava antes. */
class ListarInboxUnificadaFixadosTest {
    private final ListarAtendimentosVisiveisUseCase clientes = Mockito.mock(ListarAtendimentosVisiveisUseCase.class);
    private final FeatureService features = Mockito.mock(FeatureService.class);
    private final UsuarioContext usuarioContext = Mockito.mock(UsuarioContext.class);
    private final VerificadorDeCapacidades capacidades = Mockito.mock(VerificadorDeCapacidades.class);
    private final ListarInboxUnificadaUseCase caso = new ListarInboxUnificadaUseCase(
            clientes, Mockito.mock(ListarConversasChatUseCase.class), features, usuarioContext, capacidades);
    private final Instant agora = Instant.parse("2026-12-10T12:00:00Z");

    ListarInboxUnificadaFixadosTest() {
        when(capacidades.permite("clientes.acessar")).thenReturn(true);
        when(usuarioContext.atual()).thenReturn(new UsuarioAutenticado(UUID.randomUUID(), PapelUsuario.GESTOR, false));
    }

    @Test
    void semLayoutV2UsaAPaginacaoDeAntesENaoBuscaFixados() {
        when(features.habilitadas()).thenReturn(List.of());
        CartaoAtendimento recente = cartao(agora);
        CartaoAtendimento fixadoAntigo = fixado(cartao(agora.minusSeconds(3600)));
        when(clientes.executarPaginado(eq(VisaoAtendimento.TODOS), anyInt(), anyBoolean(), any(), any()))
                .thenReturn(List.of(recente, fixadoAntigo));

        InboxUnificada pagina = caso.executar(VisaoAtendimento.TODOS, 50, null);

        assertThat(pagina.itens()).extracting(InboxUnificada.Item::atendimentoId)
                .containsExactly(recente.atendimentoId(), fixadoAntigo.atendimentoId());
        verify(clientes, never()).executarFixados(any(), any());
        verify(clientes, never()).executarPaginadoSemFixados(any(), anyInt(), anyBoolean(), any(), any(), any());
    }

    @Test
    void comLayoutV2OsFixadosVemAntesENaoContamNoTamanho() {
        when(features.habilitadas()).thenReturn(List.of("atendimentos_layout_v2"));
        CartaoAtendimento fixadoAntigo = fixado(cartao(agora.minusSeconds(3600)));
        CartaoAtendimento recente = cartao(agora);
        CartaoAtendimento outro = cartao(agora.minusSeconds(10));
        when(clientes.executarFixados(VisaoAtendimento.TODOS, null)).thenReturn(List.of(fixadoAntigo));
        when(clientes.executarPaginadoSemFixados(eq(VisaoAtendimento.TODOS), anyInt(), anyBoolean(), any(), any(), any()))
                .thenReturn(List.of(recente, outro));

        InboxUnificada pagina = caso.executar(VisaoAtendimento.TODOS, 1, null);

        assertThat(pagina.itens()).extracting(InboxUnificada.Item::atendimentoId)
                .containsExactly(fixadoAntigo.atendimentoId(), recente.atendimentoId());
        assertThat(pagina.proximoCursor()).isNotNull();
        verify(clientes, never()).executarPaginado(any(), anyInt(), anyBoolean(), any(), any());
    }

    private static CartaoAtendimento cartao(Instant ultimaMensagem) {
        UUID atendimento = UUID.randomUUID();
        return new CartaoAtendimento(atendimento, UUID.randomUUID(), "Lead", null, null, null, "WHATSAPP", null,
                null, null, StatusAtendimento.EM_ATENDIMENTO, null, null, atendimento, "mensagem", "LEAD",
                ultimaMensagem, null, 0);
    }

    @Test
    void comOFiltroAguardandoHumanoNaoHaFixadosNoTopo() {
        when(features.habilitadas()).thenReturn(List.of("atendimentos_layout_v2"));
        var fila = Mockito.mock(com.synapse.crm.atendimento.application.filahumano.LeituraDaFilaAguardandoHumano.class);
        when(fila.habilitada()).thenReturn(true);
        CartaoAtendimento esperando = cartao(agora);
        when(clientes.executarPaginadoAguardandoHumano(eq(VisaoAtendimento.TODOS), anyInt(), anyBoolean(), any(), any()))
                .thenReturn(List.of(esperando));
        var comFila = new ListarInboxUnificadaUseCase(clientes, Mockito.mock(ListarConversasChatUseCase.class),
                features, usuarioContext, capacidades, fila);

        InboxUnificada pagina = comFila.executar(VisaoAtendimento.TODOS, 50, null, null, true);

        assertThat(pagina.itens()).extracting(InboxUnificada.Item::atendimentoId)
                .containsExactly(esperando.atendimentoId());
        assertThat(pagina.filaAguardandoHumano()).isTrue();
        verify(clientes, never()).executarFixados(any(), any());
    }

    private static CartaoAtendimento fixado(CartaoAtendimento c) {
        return new CartaoAtendimento(c.atendimentoId(), c.leadId(), c.leadNome(), null, null, null, c.canalTipo(), null,
                null, null, c.status(), null, null, c.atendimentoAtivoId(), c.ultimaMensagemPreview(),
                c.ultimaMensagemRemetenteTipo(), c.ultimaMensagemEm(), null, 0, false, null, null, null, null, null, null,
                false, false, Instant.parse("2026-12-10T11:00:00Z"), false);
    }
}
