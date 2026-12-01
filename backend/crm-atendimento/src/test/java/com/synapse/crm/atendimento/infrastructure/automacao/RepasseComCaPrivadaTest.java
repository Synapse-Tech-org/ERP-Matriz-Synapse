package com.synapse.crm.atendimento.infrastructure.automacao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.time.Duration;
import java.util.Base64;
import java.util.UUID;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;

import com.sun.net.httpserver.HttpsConfigurator;
import com.sun.net.httpserver.HttpsServer;
import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.web.client.RestClient;

import com.synapse.crm.atendimento.application.RepasseWebhookAutomacaoGateway.Repasse;
import com.synapse.crm.atendimento.application.RepasseWebhookAutomacaoGateway.ResultadoRepasse;

class RepasseComCaPrivadaTest {

    private static final String TOKEN = "token-sintetico";
    private static final String SENHA = "teste-local";

    @TempDir
    Path pasta;

    @Test
    void aceitaCaConfiguradaComHostnameValidoERejeitaCertificadoOuNomeDivergente() throws Exception {
        Path chave = pasta.resolve("repasse.p12");
        Path ca = pasta.resolve("ca.crt");
        keytool("-genkeypair", "-alias", "repasse", "-keyalg", "RSA", "-dname", "CN=localhost",
                "-ext", "SAN=dns:localhost", "-ext", "BC=ca:true", "-validity", "2",
                "-keystore", chave.toString(), "-storepass", SENHA);
        keytool("-exportcert", "-rfc", "-alias", "repasse", "-keystore", chave.toString(),
                "-storepass", SENHA, "-file", ca.toString());

        KeyStore chaves = KeyStore.getInstance(chave.toFile(), SENHA.toCharArray());
        var gerenciador = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
        gerenciador.init(chaves, SENHA.toCharArray());
        var contexto = SSLContext.getInstance("TLS");
        contexto.init(gerenciador.getKeyManagers(), null, null);

        var tokenRecebido = new AtomicReference<String>();
        var servidor = HttpsServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        servidor.setHttpsConfigurator(new HttpsConfigurator(contexto));
        servidor.createContext("/eventos", requisicao -> {
            try (requisicao) {
                tokenRecebido.set(requisicao.getRequestHeaders().getFirst("X-Synapse-Webhook-Token"));
                requisicao.sendResponseHeaders(202, -1);
            }
        });
        servidor.start();
        try {
            int porta = servidor.getAddress().getPort();
            var evento = new Repasse(UUID.randomUUID(), 1, "{}", null);
            String caBase64 = Base64.getEncoder().encodeToString(Files.readAllBytes(ca));
            assertThat(adapter("https://localhost:" + porta + "/eventos", "").repassar(evento))
                    .isEqualTo(ResultadoRepasse.TENTAR_NOVAMENTE);
            assertThat(adapter("https://127.0.0.1:" + porta + "/eventos", caBase64).repassar(evento))
                    .isEqualTo(ResultadoRepasse.TENTAR_NOVAMENTE);
            assertThat(tokenRecebido.get()).isNull();

            assertThat(adapter("https://localhost:" + porta + "/eventos", caBase64).repassar(evento))
                    .isEqualTo(ResultadoRepasse.ACEITO);
            assertThat(tokenRecebido.get()).isEqualTo(TOKEN);
        } finally {
            servidor.stop(0);
        }
    }

    @Test
    void rejeitaCaInvalidaEExigeHttpsAoConfigurarCaPrivada() {
        assertThatThrownBy(() -> adapter("http://localhost/eventos", "invalida"))
                .hasMessage("REPASSE_CA_PRIVADA_EXIGE_HTTPS");
        assertThatThrownBy(() -> adapter("https://localhost/eventos", "invalida"))
                .hasMessage("REPASSE_CA_PRIVADA_INVALIDA");
    }

    private static RepasseWebhookAutomacaoHttpAdapter adapter(String url, String ca) {
        var propriedades = new RepasseWebhookAutomacaoProperties(url, Duration.ofSeconds(5), TOKEN, ca);
        return new RepasseWebhookAutomacaoHttpAdapter(
                RestClient.builder(), propriedades, CircuitBreakerRegistry.ofDefaults());
    }

    private void keytool(String... argumentos) throws IOException, InterruptedException {
        String executavel = System.getProperty("os.name").startsWith("Windows") ? "keytool.exe" : "keytool";
        var comando = new java.util.ArrayList<String>();
        comando.add(Path.of(System.getProperty("java.home"), "bin", executavel).toString());
        comando.addAll(java.util.List.of(argumentos));
        Path log = pasta.resolve("keytool.log");
        Process processo = new ProcessBuilder(comando).redirectErrorStream(true).redirectOutput(log.toFile()).start();
        try {
            assertThat(processo.waitFor(20, TimeUnit.SECONDS)).isTrue();
            assertThat(processo.exitValue()).as(Files.readString(log)).isZero();
        } finally {
            if (processo.isAlive()) processo.destroyForcibly();
        }
    }
}
