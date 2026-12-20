package com.synapse.crm.catalogo.infrastructure.googlesheets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.net.InetAddress;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.TimeUnit;

import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import okhttp3.Dns;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.RecordedRequest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.importacao.LinkDoGoogleSheets;
import com.synapse.crm.catalogo.application.planilha.ParametrosDasPlanilhas;

/**
 * Nada sai para a internet: o Dns do teste resolve tudo para 127.0.0.1 e a troca de destino so muda esquema e
 * porta para o MockWebServer. Host, caminho e a politica de redirecionamento seguem a URL logica do Google.
 */
class ClienteGoogleSheetsOkHttpTest {

    private static final String PLANILHA = "1AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789";
    private static final Dns LOCAL = host -> List.of(InetAddress.getLoopbackAddress());

    @TempDir
    Path pasta;

    private MockWebServer servidor;

    @BeforeEach
    void subir() throws IOException {
        servidor = new MockWebServer();
        servidor.start(InetAddress.getLoopbackAddress(), 0);
    }

    @AfterEach
    void derrubar() throws IOException {
        servidor.shutdown();
    }

    @Test
    void linkValidoViraExportCsvESegueRedirecionamentoParaGoogleusercontent() throws Exception {
        servidor.enqueue(new MockResponse().setResponseCode(307)
                .setHeader("Location", "https://doc-0s-1a.googleusercontent.com/export/abc?x=1"));
        servidor.enqueue(new MockResponse().setHeader("Content-Type", "text/csv").setBody("nome;codigo\nVidro;V1\n"));
        Path destino = pasta.resolve("planilha.csv");

        cliente(LOCAL).baixar(LinkDoGoogleSheets.ler("https://docs.google.com/spreadsheets/d/" + PLANILHA
                + "/edit#gid=42"), destino, 1_000);

        RecordedRequest primeira = servidor.takeRequest(1, TimeUnit.SECONDS);
        assertThat(primeira.getPath()).isEqualTo("/spreadsheets/d/" + PLANILHA + "/export?format=csv&gid=42");
        assertThat(primeira.getHeader("Host")).startsWith("docs.google.com");
        assertThat(primeira.getHeader("Cookie")).isNull();
        RecordedRequest segunda = servidor.takeRequest(1, TimeUnit.SECONDS);
        assertThat(segunda.getHeader("Host")).startsWith("doc-0s-1a.googleusercontent.com");
        assertThat(Files.readString(destino)).isEqualTo("nome;codigo\nVidro;V1\n");
    }

    @Test
    void linkDeOutroHostOuComPortaERecusadoAntesDeQualquerChamada() {
        for (String link : List.of("https://evil.com/spreadsheets/d/" + PLANILHA,
                "https://docs.google.com.evil.com/spreadsheets/d/" + PLANILHA,
                "http://docs.google.com/spreadsheets/d/" + PLANILHA,
                "https://docs.google.com:8443/spreadsheets/d/" + PLANILHA,
                "https://user@docs.google.com/spreadsheets/d/" + PLANILHA,
                "https://docs.google.com/document/d/" + PLANILHA)) {
            assertThatThrownBy(() -> LinkDoGoogleSheets.ler(link)).isInstanceOfSatisfying(FalhaDoCatalogo.class,
                    f -> assertThat(f.motivo()).isEqualTo(Motivo.LINK_INVALIDO));
        }
        assertThat(servidor.getRequestCount()).isZero();
    }

    @Test
    void redirecionamentoParaHostForaDaListaERecusado() {
        servidor.enqueue(new MockResponse().setResponseCode(302).setHeader("Location", "https://169.254.169.254/x"));

        assertFalha(LOCAL, Motivo.LINK_INVALIDO);
        assertThat(servidor.getRequestCount()).isEqualTo(1);
    }

    @Test
    void redirecionamentoParaHttpOuOutraPortaDoGoogleERecusado() {
        servidor.enqueue(new MockResponse().setResponseCode(302)
                .setHeader("Location", "http://x.googleusercontent.com/export"));

        assertFalha(LOCAL, Motivo.LINK_INVALIDO);
        assertThat(servidor.getRequestCount()).isEqualTo(1);
    }

    @Test
    void redirecionamentoParaGoogleusercontentForaDoPadraoDoExportERecusado() {
        servidor.enqueue(new MockResponse().setResponseCode(307)
                .setHeader("Location", "https://sites.googleusercontent.com/export?x=1"));

        assertFalha(LOCAL, Motivo.LINK_INVALIDO);
        assertThat(servidor.getRequestCount()).isEqualTo(1);
    }

    @Test
    void soDocsGoogleEDocTracoGoogleusercontentSaoPermitidos() {
        assertThat(ClienteGoogleSheetsOkHttp.permitido(okhttp3.HttpUrl.get("https://docs.google.com/x"))).isTrue();
        assertThat(ClienteGoogleSheetsOkHttp.permitido(
                okhttp3.HttpUrl.get("https://doc-0s-1a.googleusercontent.com/export"))).isTrue();
        assertThat(ClienteGoogleSheetsOkHttp.permitido(
                okhttp3.HttpUrl.get("https://lh3.googleusercontent.com/a"))).isFalse();
        assertThat(ClienteGoogleSheetsOkHttp.permitido(
                okhttp3.HttpUrl.get("https://doc-1.x.googleusercontent.com/a"))).isFalse();
        assertThat(ClienteGoogleSheetsOkHttp.permitido(
                okhttp3.HttpUrl.get("https://doc-1.googleusercontent.com.atacante.io/a"))).isFalse();
    }

    @Test
    void redirecionamentoParaAccountsGoogleEPlanilhaNaoPublica() {
        servidor.enqueue(new MockResponse().setResponseCode(302)
                .setHeader("Location", "https://accounts.google.com/ServiceLogin?continue=x"));

        FalhaDoCatalogo falha = assertFalha(LOCAL, Motivo.PLANILHA_NAO_PUBLICA);
        assertThat(falha.detalhe().orElseThrow()).contains("Qualquer pessoa com o link");
    }

    @Test
    void paginaHtmlOu403EPlanilhaNaoPublica() {
        servidor.enqueue(new MockResponse().setHeader("Content-Type", "text/html; charset=utf-8").setBody("<html>"));
        assertFalha(LOCAL, Motivo.PLANILHA_NAO_PUBLICA);
        servidor.enqueue(new MockResponse().setResponseCode(403));
        assertFalha(LOCAL, Motivo.PLANILHA_NAO_PUBLICA);
    }

    @Test
    void ipInternoERecusadoPeloDns() {
        Dns resolveParaRedeInterna = new DnsPublico(host -> List.of(InetAddress.getByName("10.0.0.7")));

        assertFalha(resolveParaRedeInterna, Motivo.GOOGLE_INDISPONIVEL);
        assertThat(servidor.getRequestCount()).isZero();
    }

    @Test
    void loopbackTambemERecusadoPeloDns() {
        assertFalha(new DnsPublico(LOCAL), Motivo.GOOGLE_INDISPONIVEL);
        assertThat(servidor.getRequestCount()).isZero();
    }

    @Test
    void corpoAlemDoMaximoERecusado() {
        servidor.enqueue(new MockResponse().setHeader("Content-Type", "text/csv").setBody("x".repeat(5_000)));

        assertFalha(LOCAL, Motivo.ARQUIVO_GRANDE_DEMAIS);
    }

    @Test
    void redirecionamentosDemaisSaoRecusados() {
        for (int i = 0; i < 5; i++) {
            servidor.enqueue(new MockResponse().setResponseCode(302)
                    .setHeader("Location", "https://docs.google.com/spreadsheets/d/" + PLANILHA + "/export?n=" + i));
        }

        assertFalha(LOCAL, Motivo.LINK_INVALIDO);
        assertThat(servidor.getRequestCount()).isEqualTo(4);
    }

    @Test
    void erro5xxEIndisponivelEAbreOCircuito() {
        CircuitBreakerRegistry registro = CircuitBreakerRegistry.ofDefaults();
        ClienteGoogleSheetsOkHttp cliente = cliente(LOCAL, registro);
        for (int i = 0; i < 110; i++) {
            servidor.enqueue(new MockResponse().setResponseCode(503));
        }
        for (int i = 0; i < 110; i++) {
            assertThatThrownBy(() -> baixar(cliente)).isInstanceOfSatisfying(FalhaDoCatalogo.class,
                    f -> assertThat(f.motivo()).isEqualTo(Motivo.GOOGLE_INDISPONIVEL));
        }

        assertThat(registro.circuitBreaker(ClienteGoogleSheetsOkHttp.CIRCUITO).getState().name()).isEqualTo("OPEN");
        assertThat(servidor.getRequestCount()).isEqualTo(100);
    }

    @Test
    void recusaDoUsuarioNaoContaNoCircuito() {
        CircuitBreakerRegistry registro = CircuitBreakerRegistry.ofDefaults();
        ClienteGoogleSheetsOkHttp cliente = cliente(LOCAL, registro);
        for (int i = 0; i < 120; i++) {
            servidor.enqueue(new MockResponse().setResponseCode(403));
            assertThatThrownBy(() -> baixar(cliente)).isInstanceOf(FalhaDoCatalogo.class);
        }

        assertThat(registro.circuitBreaker(ClienteGoogleSheetsOkHttp.CIRCUITO).getState().name()).isEqualTo("CLOSED");
    }

    private FalhaDoCatalogo assertFalha(Dns dns, Motivo motivo) {
        ClienteGoogleSheetsOkHttp cliente = cliente(dns);
        try {
            baixar(cliente);
        } catch (FalhaDoCatalogo falha) {
            assertThat(falha.motivo()).isEqualTo(motivo);
            return falha;
        }
        throw new AssertionError("esperava " + motivo);
    }

    private void baixar(ClienteGoogleSheetsOkHttp cliente) {
        cliente.baixar(LinkDoGoogleSheets.ler("https://docs.google.com/spreadsheets/d/" + PLANILHA + "/edit"),
                pasta.resolve("saida.csv"), 1_000);
    }

    private ClienteGoogleSheetsOkHttp cliente(Dns dns) {
        return cliente(dns, CircuitBreakerRegistry.ofDefaults());
    }

    private ClienteGoogleSheetsOkHttp cliente(Dns dns, CircuitBreakerRegistry registro) {
        ParametrosDasPlanilhas parametros = new ParametrosDasPlanilhas(2000, Duration.ofMinutes(2),
                Duration.ofSeconds(20), Duration.ofSeconds(30), 20, 20, 1000, Duration.ofHours(24),
                new ParametrosDasPlanilhas.GoogleSheets(Duration.ofSeconds(2), Duration.ofSeconds(2),
                        Duration.ofSeconds(5), 3));
        int porta = servidor.getPort();
        return new ClienteGoogleSheetsOkHttp(parametros, registro, dns,
                url -> url.newBuilder().scheme("http").port(porta).build());
    }

}
