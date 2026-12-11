package com.synapse.crm.atendimento.application.filahumano;

import java.util.EnumSet;
import java.util.Set;

import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import com.synapse.crm.atendimento.application.AtendimentoRepositorio;
import com.synapse.crm.atendimento.domain.evento.EventoCanonicoDeAtendimento;

/**
 * Tira da fila quem deixou de esperar, <b>na mesma transacao</b> da mudanca: o listener e sincrono sobre o sinal que
 * transferir, assumir, enviar mensagem, devolver e finalizar ja publicam. A distribuicao feita pela propria fila fecha
 * o item antes de transferir, entao aqui nao sobra nada para fechar de novo.
 */
@Component
public class SaidaImediataDaFila {

    /** Os sinais que podem mudar dono ou estado. Mensagem recebida fica de fora: e o caminho quente e nao muda. */
    private static final Set<EventoCanonicoDeAtendimento.Tipo> PODEM_TIRAR_DA_FILA = EnumSet.of(
            EventoCanonicoDeAtendimento.Tipo.MENSAGEM_ENVIADA,
            EventoCanonicoDeAtendimento.Tipo.ATENDIMENTO_TRANSFERIDO,
            EventoCanonicoDeAtendimento.Tipo.ATENDIMENTO_DEVOLVIDO_IA,
            EventoCanonicoDeAtendimento.Tipo.ATENDIMENTO_FINALIZADO);

    private final AtendimentoRepositorio atendimentos;

    public SaidaImediataDaFila(AtendimentoRepositorio atendimentos) {
        this.atendimentos = atendimentos;
    }

    @EventListener
    void aoMudarOAtendimento(EventoCanonicoDeAtendimento evento) {
        if (!PODEM_TIRAR_DA_FILA.contains(evento.tipo())) {
            return;
        }
        boolean devolvido = evento.tipo() == EventoCanonicoDeAtendimento.Tipo.ATENDIMENTO_DEVOLVIDO_IA;
        atendimentos.encerrarEsperaPorHumano(evento.atendimentoId(), evento.ocorridoEm(), devolvido)
                .ifPresent(entrouEm -> LogDaFila.saiuPorMudanca(evento.atendimentoId(), entrouEm, evento.ocorridoEm()));
    }
}
