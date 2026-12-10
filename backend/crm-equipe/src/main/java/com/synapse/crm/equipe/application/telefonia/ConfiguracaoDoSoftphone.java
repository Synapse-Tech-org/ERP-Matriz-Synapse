package com.synapse.crm.equipe.application.telefonia;

import java.util.List;

/**
 * O que o navegador precisa, alem da credencial, para registrar o ramal. Vem de configuracao por instancia,
 * nunca de codigo: WSS da central, servidores ICE, metodo de DTMF e prefixo de saida.
 */
public interface ConfiguracaoDoSoftphone {

    /** Lanca {@link FalhaDaTelefonia} com {@code TELEFONIA_NAO_CONFIGURADA} se algo obrigatorio faltar. */
    Parametros parametros();

    /** Quantas credenciais um usuario pode pedir por minuto. */
    int credenciaisPorMinuto();

    enum MetodoDtmf { RFC2833, INFO }

    record Parametros(
            String wssUrl,
            String dominioDaConta,
            List<ServidorIce> iceServers,
            MetodoDtmf metodoDtmf,
            String prefixoDeSaida) {

        public Parametros {
            iceServers = List.copyOf(iceServers);
            prefixoDeSaida = prefixoDeSaida == null ? "" : prefixoDeSaida;
        }
    }

    /** Formato do RTCIceServer do navegador. {@code credential} de TURN tambem e segredo. */
    record ServidorIce(List<String> urls, String username, String credential) {

        public ServidorIce {
            urls = List.copyOf(urls);
        }

        @Override
        public String toString() {
            return "ServidorIce[urls=" + urls + ", credencial=redigida]";
        }
    }
}
