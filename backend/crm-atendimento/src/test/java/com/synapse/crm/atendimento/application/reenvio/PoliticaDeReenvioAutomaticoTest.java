package com.synapse.crm.atendimento.application.reenvio;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.Test;

class PoliticaDeReenvioAutomaticoTest {
    private static final Duration JANELA = Duration.ofMinutes(10);
    private final Instant enviadoEm = Instant.parse("2026-12-15T17:55:00Z");
    private final Instant falhouEm = enviadoEm.plusSeconds(8);

    private MensagemParaReenvio mensagem(boolean humano, boolean envioOriginal, boolean falhou,
            boolean jaAutomatica, boolean jaManual, boolean finalizado) {
        return new MensagemParaReenvio(UUID.randomUUID(), enviadoEm, UUID.randomUUID(), UUID.randomUUID(),
                humano, envioOriginal, falhou, jaAutomatica, jaManual, finalizado);
    }

    @Test void mensagemHumanaEmFalhaDentroDaJanelaAgenda() {
        var elegivel = mensagem(true, true, true, false, false, false);
        assertThat(PoliticaDeReenvioAutomatico.avaliar(elegivel, falhouEm, JANELA)).isEqualTo(DecisaoDeReenvio.AGENDAR);
    }

    @Test void mensagemQueNaoFoiEscritaPorAtendenteNaoAgenda() {
        var automacao = mensagem(false, true, true, false, false, false);
        assertThat(PoliticaDeReenvioAutomatico.avaliar(automacao, falhouEm, JANELA)).isEqualTo(DecisaoDeReenvio.NAO_E_DO_CRM);
    }

    @Test void mensagemSemEnvioOriginalNaOutboxNaoAgenda() {
        var foraDoCrm = mensagem(true, false, true, false, false, false);
        assertThat(PoliticaDeReenvioAutomatico.avaliar(foraDoCrm, falhouEm, JANELA)).isEqualTo(DecisaoDeReenvio.NAO_E_DO_CRM);
    }

    @Test void falhaDepoisDeDezMinutosNaoAgendaMasNoLimiteExatoAinda() {
        var elegivel = mensagem(true, true, true, false, false, false);
        assertThat(PoliticaDeReenvioAutomatico.avaliar(elegivel, enviadoEm.plus(JANELA).plusSeconds(1), JANELA))
                .isEqualTo(DecisaoDeReenvio.FORA_DA_JANELA);
        assertThat(PoliticaDeReenvioAutomatico.avaliar(elegivel, enviadoEm.plus(JANELA), JANELA))
                .isEqualTo(DecisaoDeReenvio.AGENDAR);
    }

    @Test void mensagemJaReenviadaManualmenteNaoAgenda() {
        var manual = mensagem(true, true, true, false, true, false);
        assertThat(PoliticaDeReenvioAutomatico.avaliar(manual, falhouEm, JANELA)).isEqualTo(DecisaoDeReenvio.JA_REENVIADA_MANUALMENTE);
    }

    @Test void atendimentoFinalizadoNaoAgenda() {
        var finalizado = mensagem(true, true, true, false, false, true);
        assertThat(PoliticaDeReenvioAutomatico.avaliar(finalizado, falhouEm, JANELA)).isEqualTo(DecisaoDeReenvio.ATENDIMENTO_FINALIZADO);
    }

    @Test void nuncaHaTerceiraTentativa() {
        var jaTentada = mensagem(true, true, true, true, false, false);
        assertThat(PoliticaDeReenvioAutomatico.avaliar(jaTentada, falhouEm, JANELA)).isEqualTo(DecisaoDeReenvio.JA_REENVIADA_AUTOMATICAMENTE);
    }

    @Test void mensagemQueNaoEstaMaisEmFalhaNaoAgenda() {
        var entregue = mensagem(true, true, false, false, false, false);
        assertThat(PoliticaDeReenvioAutomatico.avaliar(entregue, falhouEm, JANELA)).isEqualTo(DecisaoDeReenvio.NAO_ESTA_EM_FALHA);
    }
}
