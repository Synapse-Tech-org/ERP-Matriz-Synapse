package com.synapse.crm.catalogo.infrastructure.googlesheets;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.List;

import okhttp3.Dns;

import com.synapse.crm.sharedkernel.rede.EnderecoPublico;

/**
 * Resolve e recusa qualquer IP nao publico (desenho, secao 5.4). O transporte conecta nos IPs devolvidos aqui:
 * nao ha segunda resolucao que um DNS rebinding possa trocar.
 */
final class DnsPublico implements Dns {

    static final String RECUSADO = "CATALOGO_GOOGLE_DNS_RECUSADO";
    private final Dns origem;

    DnsPublico(Dns origem) {
        this.origem = origem;
    }

    @Override
    public List<InetAddress> lookup(String host) throws UnknownHostException {
        List<InetAddress> ips;
        try {
            ips = origem.lookup(host);
        } catch (UnknownHostException e) {
            throw new UnknownHostException("CATALOGO_GOOGLE_DNS_INDISPONIVEL");
        }
        if (ips.isEmpty() || ips.stream().anyMatch(ip -> !EnderecoPublico.ehPublico(ip))) {
            throw new UnknownHostException(RECUSADO);
        }
        return List.copyOf(ips);
    }
}
