package com.synapse.crm.atendimento.domain.mensagem;

/**
 * Motivos de falha que o proprio CRM grava em {@code mensagem.erro_entrega} (os do provedor chegam pelo
 * webhook, com codigo). Constantes compartilhadas para quem grava e quem le o motivo concordarem num so lugar.
 */
public final class MotivosDeFalhaDeEntrega {

    /**
     * O despacho ao provedor ficou sem resultado (E209): a mensagem pode ou nao ter saido, e nunca e reenviada
     * sozinha. E o mesmo texto de {@code atendimentos.mensagem.envioNaoConfirmado} em textos.json.
     */
    public static final String ENVIO_NAO_CONFIRMADO = "Não foi possível confirmar o envio";

    /** Recusa permanente antes de qualquer chamada ao provedor, para allowlist de homologação. */
    public static final String DESTINO_NAO_AUTORIZADO = "Destinatário não autorizado para envio nesta instância";

    /** Falha do canal sem motivo conhecido pelo CRM; e o codigo que sempre existiu para o callback com erro. */
    public static final String ENVIO_RECUSADO_PELO_CANAL = "ENVIO_RECUSADO_PELO_CANAL";

    /**
     * A Z-API aceitou o envio e depois informou "Phone number does not exist". Quando o contato conversa
     * normalmente com a mesma equipe, e uma falha intermitente do lado do WhatsApp (E251), e nao um numero
     * invalido: e o unico motivo que dispara o reenvio automatico unico.
     */
    public static final String NUMERO_NAO_ENCONTRADO_NO_WHATSAPP = "NUMERO_NAO_ENCONTRADO_NO_WHATSAPP";

    private MotivosDeFalhaDeEntrega() {}
}
