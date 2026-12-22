package com.synapse.crm.atendimento.infrastructure.canal;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.List;

import okhttp3.Dns;

import com.synapse.crm.sharedkernel.rede.EnderecoPublico;

/**
 * O proprio transporte usa os IPs validados: nao ha segunda resolucao vulneravel a rebinding. A regra de
 * endereco publico mora em {@link EnderecoPublico} (shared kernel), compartilhada com o catalogo (E258).
 */
final class ZApiDnsPublico implements Dns {
    private final Dns origem;
    ZApiDnsPublico(Dns origem) { this.origem = origem; }
    @Override public List<InetAddress> lookup(String host) throws UnknownHostException {
        List<InetAddress> ips;
        try { ips = origem.lookup(host); }
        catch (UnknownHostException e) { throw new UnknownHostException("Z_API_MIDIA_DNS_INDISPONIVEL"); }
        if (ips.isEmpty() || ips.stream().anyMatch(ip -> !EnderecoPublico.ehPublico(ip)))
            throw new UnknownHostException("Z_API_MIDIA_DNS_RECUSADO");
        return List.copyOf(ips);
    }
}
