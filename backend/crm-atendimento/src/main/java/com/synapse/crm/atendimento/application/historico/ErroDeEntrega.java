package com.synapse.crm.atendimento.application.historico;

/**
 * Motivo informado pelo provedor para uma mensagem cuja entrega falhou.
 *
 * @param reenvioAutomatico a mensagem ja teve (ou aguarda) o reenvio automatico unico (E251): a tela mostra
 *     "Tentando reenviar" enquanto ela esta pendente e o botao "Reenviar" segue disponivel se a falha se repetir
 */
public record ErroDeEntrega(Integer codigo, String titulo, boolean reenvioAutomatico) {

    public ErroDeEntrega(Integer codigo, String titulo) {
        this(codigo, titulo, false);
    }
}
