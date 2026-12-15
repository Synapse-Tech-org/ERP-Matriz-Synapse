package com.synapse.crm.atendimento.application.reenvio;

import java.time.Duration;
import java.time.Instant;

/** Regra do reenvio automatico unico (E251). Pura: sem Spring, sem banco, sem relogio proprio. */
public final class PoliticaDeReenvioAutomatico {

    private PoliticaDeReenvioAutomatico() {}

    /**
     * A ordem das guardas e a do diagnostico: a primeira que reprova e o motivo registrado.
     *
     * @param janelaMaxima quanto depois do envio original uma falha ainda justifica reenviar
     */
    public static DecisaoDeReenvio avaliar(MensagemParaReenvio mensagem, Instant agora, Duration janelaMaxima) {
        if (!mensagem.remetenteHumano() || !mensagem.possuiEnvioOriginal()) return DecisaoDeReenvio.NAO_E_DO_CRM;
        if (mensagem.reenviadaAutomaticamente()) return DecisaoDeReenvio.JA_REENVIADA_AUTOMATICAMENTE;
        if (!mensagem.falhou()) return DecisaoDeReenvio.NAO_ESTA_EM_FALHA;
        if (mensagem.reenviadaManualmente()) return DecisaoDeReenvio.JA_REENVIADA_MANUALMENTE;
        if (mensagem.atendimentoFinalizado()) return DecisaoDeReenvio.ATENDIMENTO_FINALIZADO;
        if (Duration.between(mensagem.enviadoEm(), agora).compareTo(janelaMaxima) > 0) {
            return DecisaoDeReenvio.FORA_DA_JANELA;
        }
        return DecisaoDeReenvio.AGENDAR;
    }
}
