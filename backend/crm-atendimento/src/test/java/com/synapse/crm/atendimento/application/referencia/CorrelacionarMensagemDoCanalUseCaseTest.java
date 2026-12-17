package com.synapse.crm.atendimento.application.referencia;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;

import com.synapse.crm.atendimento.application.MensagemRepositorio.StatusDeEntregaAplicado;
import com.synapse.crm.atendimento.application.reenvio.AgendarReenvioAutomaticoUseCase;
import com.synapse.crm.atendimento.application.referencia.CorrelacionarMensagemDoCanalUseCase.Vinculo;
import com.synapse.crm.atendimento.domain.canal.IdentidadeDeMensagemDoCanal;
import com.synapse.crm.atendimento.domain.canal.TradutorDeCanal.StatusComIdentidade;
import com.synapse.crm.atendimento.domain.evento.MudancaDeStatusDeEntrega;
import com.synapse.crm.atendimento.domain.mensagem.StatusEntrega;

class CorrelacionarMensagemDoCanalUseCaseTest {
    private static final String NUMERO_NAO_ENCONTRADO = "NUMERO_NAO_ENCONTRADO_NO_WHATSAPP";

    private final CorrelacaoDeMensagemDoCanalRepositorio repositorio = mock(CorrelacaoDeMensagemDoCanalRepositorio.class);
    private final ApplicationEventPublisher eventos = mock(ApplicationEventPublisher.class);
    private final AgendarReenvioAutomaticoUseCase reenvio = mock(AgendarReenvioAutomaticoUseCase.class);
    private final Instant agora = Instant.parse("2026-10-24T12:00:00Z");
    private final IdentidadeDeMensagemDoCanal chave = new IdentidadeDeMensagemDoCanal("z-api", "A", "WHATSAPP", "w-1");
    private final UUID mensagem = UUID.randomUUID(), atendimento = UUID.randomUUID(), lead = UUID.randomUUID();
    private final CorrelacionarMensagemDoCanalUseCase caso = new CorrelacionarMensagemDoCanalUseCase(
            repositorio, eventos, Clock.fixed(agora, ZoneOffset.UTC), reenvio);

    @Test void vinculoAceitoAplicaStatusAntecipadoEPublicaMudanca() {
        when(repositorio.registrar(chave, mensagem, agora, atendimento)).thenReturn(true);
        when(repositorio.aplicar(chave, null)).thenReturn(Optional.of(new StatusDeEntregaAplicado(mensagem, atendimento, lead, StatusEntrega.LIDO)));
        caso.executar(List.of(new Vinculo(chave, mensagem, agora, atendimento)), List.of());
        verify(eventos).publishEvent(new MudancaDeStatusDeEntrega(mensagem, atendimento, lead, "LIDO", agora));
    }

    @Test void conflitoNaoRoubaAliasNemAplicaStatusDaOutraMensagem() {
        when(repositorio.registrar(chave, mensagem, agora, atendimento)).thenReturn(false);
        caso.executar(List.of(new Vinculo(chave, mensagem, agora, atendimento)), List.of());
        verify(repositorio, never()).aplicar(any(), any());
        verifyNoInteractions(eventos);
    }

    @Test void observacaoDuplicadaSemMudancaNaoPublicaEvento() {
        var observacao = new StatusComIdentidade(chave, StatusEntrega.LIDO, agora);
        when(repositorio.aplicar(chave, null)).thenReturn(Optional.empty());
        caso.executar(List.of(), List.of(observacao));
        var ordem = inOrder(repositorio);
        ordem.verify(repositorio).observar(observacao);
        ordem.verify(repositorio).aplicar(chave, null);
        verifyNoInteractions(eventos);
        verifyNoInteractions(reenvio);
    }

    @Test void motivoDaFalhaChegaAteAAplicacaoDoStatus() {
        var observacao = new StatusComIdentidade(chave, StatusEntrega.FALHOU, agora, NUMERO_NAO_ENCONTRADO);
        var aplicado = new StatusDeEntregaAplicado(mensagem, atendimento, lead, StatusEntrega.FALHOU);
        when(repositorio.aplicar(chave, NUMERO_NAO_ENCONTRADO)).thenReturn(Optional.of(aplicado));
        caso.executar(List.of(), List.of(observacao));
        verify(repositorio).aplicar(chave, NUMERO_NAO_ENCONTRADO);
        verify(reenvio).executar(aplicado, NUMERO_NAO_ENCONTRADO);
    }

    @Test void falhaReagendadaPublicaPendenteComAMarcaDoReenvioENaoPiscaAFalha() {
        var observacao = new StatusComIdentidade(chave, StatusEntrega.FALHOU, agora, NUMERO_NAO_ENCONTRADO);
        var aplicado = new StatusDeEntregaAplicado(mensagem, atendimento, lead, StatusEntrega.FALHOU);
        when(repositorio.aplicar(chave, NUMERO_NAO_ENCONTRADO)).thenReturn(Optional.of(aplicado));
        when(reenvio.executar(aplicado, NUMERO_NAO_ENCONTRADO)).thenReturn(true);

        caso.executar(List.of(), List.of(observacao));

        var evento = ArgumentCaptor.forClass(MudancaDeStatusDeEntrega.class);
        verify(eventos).publishEvent(evento.capture());
        assertThat(evento.getValue().statusEntrega()).isEqualTo("PENDENTE");
        assertThat(evento.getValue().reenvioAutomatico()).isTrue();
        assertThat(evento.getValue().motivoDaFalha()).isEqualTo(NUMERO_NAO_ENCONTRADO);
    }

    @Test void segundaFalhaPublicaFalhaFinalComOMotivoESemNovoAgendamento() {
        var observacao = new StatusComIdentidade(chave, StatusEntrega.FALHOU, agora, NUMERO_NAO_ENCONTRADO);
        var aplicado = new StatusDeEntregaAplicado(mensagem, atendimento, lead, StatusEntrega.FALHOU, true);
        when(repositorio.aplicar(chave, NUMERO_NAO_ENCONTRADO)).thenReturn(Optional.of(aplicado));
        when(reenvio.executar(aplicado, NUMERO_NAO_ENCONTRADO)).thenReturn(false);

        caso.executar(List.of(), List.of(observacao));

        verify(eventos).publishEvent(
                new MudancaDeStatusDeEntrega(mensagem, atendimento, lead, "FALHOU", agora, NUMERO_NAO_ENCONTRADO, true));
    }

    @Test void statusAntecipadoAplicadoNoVinculoCaiNoGenericoESemMotivoParaReenviar() {
        // O motivo viaja so em memoria: se o callback chegou antes da correlacao, o status foi guardado sem ele.
        when(repositorio.registrar(chave, mensagem, agora, atendimento)).thenReturn(true);
        var aplicado = new StatusDeEntregaAplicado(mensagem, atendimento, lead, StatusEntrega.FALHOU);
        when(repositorio.aplicar(chave, null)).thenReturn(Optional.of(aplicado));

        caso.executar(List.of(new Vinculo(chave, mensagem, agora, atendimento)), List.of());

        verify(repositorio).aplicar(chave, null);
        verify(reenvio).executar(aplicado, null);
    }
}
