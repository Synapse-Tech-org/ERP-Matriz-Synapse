package com.synapse.crm.sharedkernel.rede;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.InetAddress;
import java.net.UnknownHostException;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class EnderecoPublicoTest {

    @ParameterizedTest
    @ValueSource(strings = {
        "0.0.0.0", "0.1.2.3", "10.0.0.1", "10.255.255.255", "127.0.0.1", "127.8.8.8",
        "100.64.0.1", "100.127.255.255", "169.254.169.254", "172.16.1.1", "172.31.255.255",
        "192.168.1.1", "192.0.0.1", "192.0.2.10", "198.18.0.1", "198.19.255.255", "198.51.100.7",
        "203.0.113.9", "224.0.0.1", "239.1.1.1", "240.0.0.1", "255.255.255.255",
        "::", "::1", "fc00::1", "fd12:3456::1", "fe80::1", "ff02::1", "2001:db8::1", "2001::1",
        "2001:1::1", "2002:c0a8:101::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "4000::1"
    })
    @DisplayName("recusa rede privada, loopback, link-local, CGNAT, multicast, reservado e documentacao")
    void recusaNaoPublicos(String endereco) throws UnknownHostException {
        assertThat(EnderecoPublico.ehPublico(InetAddress.getByName(endereco))).as(endereco).isFalse();
    }

    @ParameterizedTest
    @ValueSource(strings = {
        "8.8.8.8", "1.1.1.1", "142.250.79.14", "172.15.255.255", "172.32.0.1", "100.63.255.255",
        "100.128.0.1", "169.253.1.1", "192.169.0.1", "198.17.0.1", "198.51.101.1", "203.0.114.1",
        "223.255.255.254", "2606:4700:4700::1111", "2800:3f0:4001::200e", "2001:4860:4860::8888",
        "::ffff:8.8.8.8"
    })
    @DisplayName("aceita enderecos da internet publica, inclusive nas bordas dos blocos recusados")
    void aceitaPublicos(String endereco) throws UnknownHostException {
        assertThat(EnderecoPublico.ehPublico(InetAddress.getByName(endereco))).as(endereco).isTrue();
    }

    @Test
    @DisplayName("nulo nunca e publico")
    void nulo() {
        assertThat(EnderecoPublico.ehPublico(null)).isFalse();
    }
}
