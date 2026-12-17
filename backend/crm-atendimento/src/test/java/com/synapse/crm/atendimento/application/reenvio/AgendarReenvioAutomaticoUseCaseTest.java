package com.synapse.crm.atendimento.application.reenvio;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.synapse.crm.atendimento.application.MensagemRepositorio.StatusDeEntregaAplicado;
import com.synapse.crm.atendimento.domain.mensagem.StatusEntrega;

class AgendarReenvioAutomaticoUseCaseTest {
    private static final String NUMERO_NAO_ENCONTRADO = "NUMERO_NAO_ENCONTRADO_NO_WHATSAPP";

    private final ReenvioAutomaticoRepositorio repositorio = mock(ReenvioAutomaticoRepositorio.class);
    private final Instant enviadoEm = Instant.parse("2026-12-15T17:55:00Z");
    private final Instant agora = enviadoEm.plusSeconds(8);
    private final Clock relogio = Clock.fixed(agora, ZoneOffset.UTC);
    private final UUID mensagem = UUID.randomUUID(), atendimento = UUID.randomUUID(), lead = UUID.randomUUID();
    private final StatusDeEntregaAplicado falha = new StatusDeEntregaAplicado(mensagem, atendimento, lead, StatusEntrega.FALHOU);
    private final MensagemParaReenvio elegivel =
            new MensagemParaReenvio(mensagem, enviadoEm, atendimento, lead, true, true, true, false, false, false);

    private AgendarReenvioAutomaticoUseCase caso(long atrasoEmSegundos) {
        return new AgendarReenvioAutomaticoUseCase(repositorio, relogio, atrasoEmSegundos, 600);
    }

    private MensagemParaReenvio com(boolean humano, boolean manual, boolean finalizado) {
        return new MensagemParaReenvio(mensagem, enviadoEm, atendimento, lead, humano, true, true, false, manual, finalizado);
    }

    @Test void falhaDeNumeroNaoEncontradoEmMensagemHumanaAgendaComOAtrasoConfigurado() {
        when(repositorio.bloquearParaReenvio(mensagem)).thenReturn(Optional.of(elegivel));
        when(repositorio.agendar(elegivel, agora, Duration.ofSeconds(90))).thenReturn(true);

        assertThat(caso(90).executar(falha, NUMERO_NAO_ENCONTRADO)).isTrue();

        verify(repositorio).agendar(elegivel, agora, Duration.ofSeconds(90));
    }

    @Test void outroMotivoOuSemMotivoNaoTocaNoBanco() {
        assertThat(caso(90).executar(falha, "ENVIO_RECUSADO_PELO_CANAL")).isFalse();
        assertThat(caso(90).executar(falha, null)).isFalse();
        verifyNoInteractions(repositorio);
    }

    @Test void statusQueNaoEFalhaNaoTocaNoBanco() {
        var enviado = new StatusDeEntregaAplicado(mensagem, atendimento, lead, StatusEntrega.ENVIADO);
        assertThat(caso(90).executar(enviado, null)).isFalse();
        verifyNoInteractions(repositorio);
    }

    @Test void configuracaoZeroDesligaSemTocarNoBanco() {
        assertThat(caso(0).executar(falha, NUMERO_NAO_ENCONTRADO)).isFalse();
        verifyNoInteractions(repositorio);
    }

    @Test void mensagemDaAutomacaoNaoAgenda() {
        when(repositorio.bloquearParaReenvio(mensagem)).thenReturn(Optional.of(com(false, false, false)));
        assertThat(caso(90).executar(falha, NUMERO_NAO_ENCONTRADO)).isFalse();
        verify(repositorio, never()).agendar(any(), any(), any());
    }

    @Test void falhaDepoisDeDezMinutosNaoAgenda() {
        var tardia = Clock.fixed(enviadoEm.plus(Duration.ofMinutes(10)).plusSeconds(1), ZoneOffset.UTC);
        when(repositorio.bloquearParaReenvio(mensagem)).thenReturn(Optional.of(elegivel));
        assertThat(new AgendarReenvioAutomaticoUseCase(repositorio, tardia, 90, 600)
                .executar(falha, NUMERO_NAO_ENCONTRADO)).isFalse();
        verify(repositorio, never()).agendar(any(), any(), any());
    }

    @Test void mensagemJaReenviadaManualmenteNaoAgenda() {
        when(repositorio.bloquearParaReenvio(mensagem)).thenReturn(Optional.of(com(true, true, false)));
        assertThat(caso(90).executar(falha, NUMERO_NAO_ENCONTRADO)).isFalse();
        verify(repositorio, never()).agendar(any(), any(), any());
    }

    @Test void atendimentoFinalizadoNaoAgenda() {
        when(repositorio.bloquearParaReenvio(mensagem)).thenReturn(Optional.of(com(true, false, true)));
        assertThat(caso(90).executar(falha, NUMERO_NAO_ENCONTRADO)).isFalse();
        verify(repositorio, never()).agendar(any(), any(), any());
    }

    @Test void mensagemInexistenteOuApagadaNaoAgenda() {
        when(repositorio.bloquearParaReenvio(mensagem)).thenReturn(Optional.empty());
        assertThat(caso(90).executar(falha, NUMERO_NAO_ENCONTRADO)).isFalse();
        verify(repositorio, never()).agendar(any(), any(), any());
    }

    @Test void segundaFalhaDepoisDoReenvioAutomaticoEFinalESemTerceiraTentativa() {
        var segundaFalha = new StatusDeEntregaAplicado(mensagem, atendimento, lead, StatusEntrega.FALHOU, true);
        assertThat(caso(90).executar(segundaFalha, NUMERO_NAO_ENCONTRADO)).isFalse();
        verifyNoInteractions(repositorio);
    }

    @Test void outraExecucaoJaAgendouEntaoNaoHaSegundoAgendamento() {
        when(repositorio.bloquearParaReenvio(mensagem)).thenReturn(Optional.of(elegivel));
        when(repositorio.agendar(elegivel, agora, Duration.ofSeconds(90))).thenReturn(false);
        assertThat(caso(90).executar(falha, NUMERO_NAO_ENCONTRADO)).isFalse();
    }
}
