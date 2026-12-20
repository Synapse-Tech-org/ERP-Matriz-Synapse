package com.synapse.crm.catalogo.infrastructure.storage;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import io.github.resilience4j.circuitbreaker.CircuitBreakerRegistry;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.MinIOContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.utility.DockerImageName;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.PoliticaDeEnvio;

/**
 * O adaptador contra um MinIO real (a mesma imagem do compose e do Dokploy): a PostPolicy aceita exatamente o POST
 * que a tela faz (XHR {@code multipart/form-data}, todos os campos e o {@code file} por ultimo, sem token do CRM) e
 * recusa o que foge dela; a URL de leitura funciona e expira; a remocao e idempotente; o CORS padrao do MinIO
 * deixa o navegador enviar de outro dominio.
 */
@Testcontainers
class MinioArmazenamentoDoCatalogoIT {

    private static final DockerImageName IMAGEM = DockerImageName
            // A MinIO tirou as imagens publicas do quay.io e do Docker Hub (pull anonimo da 401); a da
            // Chainguard e publica e roda o mesmo binario (entrypoint /usr/bin/minio).
            .parse("cgr.dev/chainguard/minio:latest")
            .asCompatibleSubstituteFor("minio/minio");
    private static final long CINCO_MB = 5L * 1024 * 1024;
    private static final String ORIGEM_DO_CRM = "https://crm.cliente.exemplo";

    @Container
    private static final MinIOContainer MINIO = new MinIOContainer(IMAGEM);

    private static MinioArmazenamentoDoCatalogo armazenamento;
    private final HttpClient http = HttpClient.newHttpClient();

    @BeforeAll
    static void criarAdaptador() {
        var propriedades = new ArmazenamentoDoCatalogoProperties(MINIO.getS3URL(), "", "synapse-teste-catalogo",
                MINIO.getUserName(), MINIO.getPassword(), "us-east-1", Duration.ofSeconds(5), Duration.ofSeconds(30));
        armazenamento = new MinioArmazenamentoDoCatalogo(propriedades, CircuitBreakerRegistry.ofDefaults());
    }

    @Test
    @DisplayName("politica: POST multipart do tipo certo e ate 5 MB entra; o objeto fica com o Content-Type fixado")
    void politicaAceita() throws Exception {
        String chave = chave();
        PoliticaDeEnvio politica = armazenamento.politicaDeEnvio(chave, "image/png", CINCO_MB, Duration.ofMinutes(10));
        byte[] arquivo = bytes(CINCO_MB);

        HttpResponse<String> resposta = enviar(politica, Map.of(), arquivo);

        assertThat(resposta.statusCode()).as(resposta.body()).isEqualTo(204);
        assertThat(armazenamento.tamanho(chave)).contains(CINCO_MB);
        try (InputStream lido = armazenamento.abrir(chave)) {
            assertThat(lido.readAllBytes()).isEqualTo(arquivo);
        }
        assertThat(politica.campos()).containsEntry("key", chave).containsEntry("Content-Type", "image/png")
                .containsKeys("policy", "x-amz-signature", "x-amz-credential", "x-amz-algorithm", "x-amz-date");
        assertThat(politica.url().toString()).isEqualTo(MINIO.getS3URL() + "/synapse-teste-catalogo");
    }

    @Test
    @DisplayName("politica: arquivo acima de 5 MB e recusado pelo proprio storage")
    void politicaRecusaGrande() throws Exception {
        String chave = chave();
        PoliticaDeEnvio politica = armazenamento.politicaDeEnvio(chave, "image/png", CINCO_MB, Duration.ofMinutes(10));

        HttpResponse<String> resposta = enviar(politica, Map.of(), bytes(CINCO_MB + 1));

        assertThat(resposta.statusCode()).isEqualTo(400);
        assertThat(resposta.body()).contains("EntityTooLarge");
        assertThat(armazenamento.tamanho(chave)).isEmpty();
    }

    @Test
    @DisplayName("politica: outro Content-Type ou outra chave sao recusados (403)")
    void politicaRecusaOutroTipoEOutraChave() throws Exception {
        String chave = chave();
        PoliticaDeEnvio politica = armazenamento.politicaDeEnvio(chave, "image/png", CINCO_MB, Duration.ofMinutes(10));

        HttpResponse<String> outroTipo = enviar(politica, Map.of("Content-Type", "text/html"), bytes(10));
        HttpResponse<String> outraChave = enviar(politica, Map.of("key", "produtos/outro/original"), bytes(10));

        assertThat(outroTipo.statusCode()).as(outroTipo.body()).isEqualTo(403);
        assertThat(outraChave.statusCode()).as(outraChave.body()).isEqualTo(403);
        assertThat(armazenamento.tamanho(chave)).isEmpty();
        assertThat(armazenamento.tamanho("produtos/outro/original")).isEmpty();
    }

    @Test
    @DisplayName("CORS: o MinIO responde ao preflight do navegador vindo do dominio do CRM")
    void corsDoNavegador() throws Exception {
        PoliticaDeEnvio politica = armazenamento.politicaDeEnvio(chave(), "image/png", CINCO_MB, Duration.ofMinutes(10));

        HttpResponse<String> preflight = http.send(HttpRequest.newBuilder(politica.url())
                .method("OPTIONS", HttpRequest.BodyPublishers.noBody())
                .header("Origin", ORIGEM_DO_CRM)
                .header("Access-Control-Request-Method", "POST")
                .build(), HttpResponse.BodyHandlers.ofString());

        assertThat(preflight.statusCode()).isBetween(200, 204);
        assertThat(preflight.headers().firstValue("Access-Control-Allow-Origin"))
                .hasValueSatisfying(origem -> assertThat(origem).isIn("*", ORIGEM_DO_CRM));
    }

    @Test
    @DisplayName("URL de leitura: funciona, leva o nome de download e expira")
    void urlDeLeitura() throws Exception {
        String chave = chave();
        armazenamento.salvar(new ByteArrayInputStream(bytes(64)), 64, chave, "image/webp");

        URI url = armazenamento.urlDeLeitura(chave, Duration.ofSeconds(3), Optional.of("Catálogo março.csv"));
        HttpResponse<byte[]> lida = http.send(HttpRequest.newBuilder(url).build(), HttpResponse.BodyHandlers.ofByteArray());

        assertThat(lida.statusCode()).isEqualTo(200);
        assertThat(lida.body()).isEqualTo(bytes(64));
        assertThat(lida.headers().firstValue("Content-Disposition")).hasValueSatisfying(valor -> assertThat(valor)
                .startsWith("attachment;").contains("filename*=UTF-8''Cat%C3%A1logo%20mar%C3%A7o.csv"));
        await().atMost(Duration.ofSeconds(15)).pollInterval(Duration.ofMillis(500)).until(() -> http
                .send(HttpRequest.newBuilder(url).build(), HttpResponse.BodyHandlers.discarding()).statusCode() == 403);
    }

    @Test
    @DisplayName("remocao: some do storage, repetir nao e erro, abrir o que nao existe e NAO_ENCONTRADO")
    void remocao() {
        String chave = chave();
        armazenamento.salvar(new ByteArrayInputStream(bytes(10)), 10, chave, "image/webp");

        armazenamento.remover(chave);
        armazenamento.remover(chave);

        assertThat(armazenamento.tamanho(chave)).isEmpty();
        assertThatThrownBy(() -> armazenamento.abrir(chave)).isInstanceOfSatisfying(FalhaDoCatalogo.class,
                falha -> assertThat(falha.motivo()).isEqualTo(Motivo.NAO_ENCONTRADO));
    }

    @Test
    @DisplayName("storage fora do ar: STORAGE_INDISPONIVEL, sem excecao do SDK")
    void storageFora() {
        var fora = new MinioArmazenamentoDoCatalogo(new ArmazenamentoDoCatalogoProperties("http://127.0.0.1:1", "",
                "qualquer", "a", "b", "us-east-1", Duration.ofSeconds(1), Duration.ofSeconds(1)),
                CircuitBreakerRegistry.ofDefaults());

        assertThatThrownBy(() -> fora.tamanho("x")).isInstanceOfSatisfying(FalhaDoCatalogo.class,
                falha -> assertThat(falha.motivo()).isEqualTo(Motivo.STORAGE_INDISPONIVEL));
        assertThat(fora.urlDeLeitura("x", Duration.ofMinutes(5), Optional.empty()).getHost()).isEqualTo("127.0.0.1");
    }

    // ---- apoio ---------------------------------------------------------------------------

    private static String chave() {
        return "produtos/" + UUID.randomUUID() + "/" + UUID.randomUUID() + "/original";
    }

    private static byte[] bytes(long tamanho) {
        byte[] bytes = new byte[Math.toIntExact(tamanho)];
        Arrays.fill(bytes, (byte) 7);
        return bytes;
    }

    /**
     * O que a tela faz: {@code multipart/form-data} com os campos da politica na ordem recebida e o {@code file} por
     * ultimo, sem Authorization. {@code trocas} simula um navegador adulterado.
     */
    private HttpResponse<String> enviar(PoliticaDeEnvio politica, Map<String, String> trocas, byte[] arquivo)
            throws IOException, InterruptedException {
        Map<String, String> campos = new LinkedHashMap<>(politica.campos());
        campos.putAll(trocas);
        String fronteira = "----synapse" + UUID.randomUUID();
        var corpo = new ByteArrayOutputStream();
        campos.forEach((nome, valor) -> corpo.writeBytes(("--" + fronteira + "\r\nContent-Disposition: form-data; name=\""
                + nome + "\"\r\n\r\n" + valor + "\r\n").getBytes(StandardCharsets.UTF_8)));
        corpo.writeBytes(("--" + fronteira + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"foto.png\""
                + "\r\nContent-Type: " + campos.get("Content-Type") + "\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        corpo.writeBytes(arquivo);
        corpo.writeBytes(("\r\n--" + fronteira + "--\r\n").getBytes(StandardCharsets.UTF_8));
        return http.send(HttpRequest.newBuilder(politica.url())
                .header("Content-Type", "multipart/form-data; boundary=" + fronteira)
                .header("Origin", ORIGEM_DO_CRM)
                .POST(HttpRequest.BodyPublishers.ofByteArray(corpo.toByteArray()))
                .build(), HttpResponse.BodyHandlers.ofString());
    }
}
