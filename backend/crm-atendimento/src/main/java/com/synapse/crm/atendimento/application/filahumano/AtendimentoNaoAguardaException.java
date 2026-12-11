package com.synapse.crm.atendimento.application.filahumano;

import java.util.UUID;

/**
 * So espera por atendente quem esta {@code EM_IA} e sem dono. Cobre o atendimento ja transferido (a cirurgia, que vai
 * direto pelo destino explicito), assumido, finalizado ou devolvido: nao ha o que aguardar.
 */
public class AtendimentoNaoAguardaException extends RuntimeException {

    public AtendimentoNaoAguardaException(UUID atendimentoId, String status, boolean comAtendente) {
        super("atendimento " + atendimentoId + " nao aguarda atendente: status=" + status + ", comAtendente=" + comAtendente);
    }
}
