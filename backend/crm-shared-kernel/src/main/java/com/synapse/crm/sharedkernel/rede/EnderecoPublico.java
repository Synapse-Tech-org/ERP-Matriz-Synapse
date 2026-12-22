package com.synapse.crm.sharedkernel.rede;

import java.net.InetAddress;

/**
 * Decide se um IP ja resolvido pertence a internet publica. E a regra que impede um cliente HTTP de saida
 * (midia da Z-API, Google Sheets do catalogo) de alcancar a rede interna da instancia (SSRF).
 *
 * <p>Recebe o endereco resolvido, nunca o nome: quem chama aplica a regra dentro do proprio {@code Dns} do
 * transporte e conecta exatamente nos IPs aprovados, sem segunda resolucao vulneravel a rebinding.
 *
 * <p>IPv4: recusa os blocos privados, de loopback, link-local, CGNAT (100.64/10), multicast e reservados,
 * documentacao e benchmark. IPv6: aceita so global unicast 2000::/3 e, dentro dele, recusa os blocos
 * especiais 2001::/23 (Teredo, ORCHID...), 2001:db8::/32 (documentacao) e 2002::/16 (6to4). Um IPv4
 * mapeado em IPv6 ({@code ::ffff:a.b.c.d}) ja chega como {@code Inet4Address} e cai na regra do IPv4.
 */
public final class EnderecoPublico {

    private EnderecoPublico() {}

    public static boolean ehPublico(InetAddress ip) {
        if (ip == null || ip.isAnyLocalAddress() || ip.isLoopbackAddress() || ip.isLinkLocalAddress()
                || ip.isSiteLocalAddress() || ip.isMulticastAddress()) {
            return false;
        }
        byte[] b = ip.getAddress();
        if (b.length == 4) {
            return ipv4Publico(b);
        }
        return b.length == 16 && ipv6Publico(b);
    }

    private static boolean ipv4Publico(byte[] b) {
        int a = b[0] & 255;
        int c = b[1] & 255;
        int d = b[2] & 255;
        return !(a == 0 || a == 10 || a == 127 || a >= 224
                || (a == 100 && c >= 64 && c <= 127) || (a == 169 && c == 254)
                || (a == 172 && c >= 16 && c <= 31) || (a == 192 && (c == 168 || c == 0))
                || (a == 198 && (c == 18 || c == 19 || (c == 51 && d == 100)))
                || (a == 203 && c == 0 && d == 113));
    }

    /** Somente global unicast 2000::/3; exclui blocos especiais 2001::/23 e 2002::/16. */
    private static boolean ipv6Publico(byte[] b) {
        return (b[0] & 224) == 32
                && !((b[0] & 255) == 32 && ((b[1] & 255) == 2
                        || ((b[1] & 255) == 1 && ((b[2] & 255) <= 1
                                || ((b[2] & 255) == 13 && (b[3] & 255) == 184)))));
    }
}
