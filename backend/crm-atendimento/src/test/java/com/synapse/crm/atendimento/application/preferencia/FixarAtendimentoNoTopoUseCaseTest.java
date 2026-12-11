package com.synapse.crm.atendimento.application.preferencia;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;

import com.synapse.crm.atendimento.application.AtendimentoRepositorio;
import com.synapse.crm.atendimento.application.RecursoDeAtendimentoIndisponivelException;
import com.synapse.crm.atendimento.domain.atendimento.Atendimento;
import com.synapse.crm.sharedkernel.identidade.PapelUsuario;
import com.synapse.crm.sharedkernel.identidade.UsuarioAutenticado;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

class FixarAtendimentoNoTopoUseCaseTest {

    private final AtendimentoRepositorio atendimentos = mock(AtendimentoRepositorio.class);
    private final PreferenciaDoAtendimentoRepositorio preferencias = mock(PreferenciaDoAtendimentoRepositorio.class);
    private final UsuarioContext usuarioContext = mock(UsuarioContext.class);
    private final ApplicationEventPublisher eventos = mock(ApplicationEventPublisher.class);
    private final Instant agora = Instant.parse("2026-12-10T12:00:00Z");
    private final UUID usuario = UUID.randomUUID();
    private final UUID atendimento = UUID.randomUUID();
    private final FixarAtendimentoNoTopoUseCase caso = new FixarAtendimentoNoTopoUseCase(
            atendimentos, preferencias, usuarioContext, Clock.fixed(agora, ZoneOffset.UTC), eventos, 3);

    @BeforeEach
    void preparar() {
        when(usuarioContext.atual()).thenReturn(new UsuarioAutenticado(usuario, PapelUsuario.ATENDENTE, false));
    }

    @Test
    void fixaComOLimiteConfiguradoEAvisaAsOutrasAbas() {
        when(atendimentos.porId(atendimento)).thenReturn(Optional.of(mock(Atendimento.class)));
        when(preferencias.fixar(atendimento, usuario, agora, 3)).thenReturn(true);

        caso.executar(atendimento, true);

        verify(preferencias).fixar(atendimento, usuario, agora, 3);
        verify(eventos).publishEvent(new PreferenciaDoAtendimentoAlterada(usuario));
    }

    @Test
    void noLimiteRecusaSemAvisar() {
        when(atendimentos.porId(atendimento)).thenReturn(Optional.of(mock(Atendimento.class)));
        when(preferencias.fixar(atendimento, usuario, agora, 3)).thenReturn(false);

        assertThatThrownBy(() -> caso.executar(atendimento, true))
                .isInstanceOf(LimiteDeFixadosAtingidoException.class)
                .satisfies(erro -> assertThat(((LimiteDeFixadosAtingidoException) erro).limite()).isEqualTo(3));
        verify(eventos, never()).publishEvent(any());
    }

    @Test
    void atendimentoQueONaoAlcancaNaoGravaNada() {
        when(atendimentos.porId(atendimento)).thenReturn(Optional.empty());

        assertThatThrownBy(() -> caso.executar(atendimento, false))
                .isInstanceOf(RecursoDeAtendimentoIndisponivelException.class);
        verify(preferencias, never()).desafixar(any(), any(), any());
        verify(eventos, never()).publishEvent(any());
    }

    @Test
    void limiteMenorQueUmNaoSobe() {
        assertThatThrownBy(() -> new FixarAtendimentoNoTopoUseCase(
                atendimentos, preferencias, usuarioContext, Clock.systemUTC(), eventos, 0))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
