package com.synapse.crm.app.catalogo;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.MinIOContainer;
import org.testcontainers.utility.DockerImageName;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;
import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;

/**
 * O fluxo das fotos com o adaptador de producao e um MinIO real: o POST que a tela faz (XHR multipart, campos da
 * politica e {@code file} por ultimo, sem token do CRM) entra; o job gera as miniaturas no bucket; trocar a foto e
 * apagar removem os objetos de verdade depois da limpeza.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "synapse.catalogo.imagens.intervalo-ms=3600000",
            "synapse.catalogo.imagens.limpeza-intervalo-ms=3600000"
        })
@ActiveProfiles("dev")
class FotoDoProdutoMinioIT extends PostgresIT {

    private static final MinIOContainer MINIO = new MinIOContainer(DockerImageName
            // A MinIO tirou as imagens publicas do quay.io e do Docker Hub (pull anonimo da 401); a da
            // Chainguard e publica e roda o mesmo binario (entrypoint /usr/bin/minio).
            .parse("cgr.dev/chainguard/minio:latest")
            .asCompatibleSubstituteFor("minio/minio"));
    private static final List<String> VARIANTES = List.of("original", "p.webp", "m.webp", "g.webp");

    static {
        MINIO.start();
    }

    @DynamicPropertySource
    static void storage(DynamicPropertyRegistry registro) {
        registro.add("synapse.catalogo.storage.endpoint", MINIO::getS3URL);
        registro.add("synapse.catalogo.storage.url-publica", MINIO::getS3URL);
        registro.add("synapse.catalogo.storage.bucket", () -> "synapse-it-catalogo");
        registro.add("synapse.catalogo.storage.access-key", MINIO::getUserName);
        registro.add("synapse.catalogo.storage.secret-key", MINIO::getPassword);
    }

    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapeador;
    @Autowired private ArmazenamentoDoCatalogo armazenamento;
    @Autowired private AgendadorDeImagensDoCatalogo agendador;

    private final HttpClient navegador = HttpClient.newHttpClient();
    private UUID produto;

    @AfterEach
    void limpar() {
        jdbc.update("UPDATE feature_flag SET habilitado = FALSE WHERE chave = 'automacao_produtos'");
        if (produto != null) {
            jdbc.update("DELETE FROM produto_evento WHERE produto_id = ?", produto);
            jdbc.update("DELETE FROM produto_imagem WHERE produto_id = ?", produto);
            jdbc.update("DELETE FROM produto WHERE id = ?", produto);
        }
    }

    @Test
    @DisplayName("MinIO real: envio direto, miniaturas no bucket, troca e remocao apagam os objetos")
    void fluxoComMinio() throws Exception {
        jdbc.update("UPDATE feature_flag SET habilitado = TRUE WHERE chave = 'automacao_produtos'");
        produto = jdbc.queryForObject("INSERT INTO produto (nome, nome_ordem, busca) VALUES ('Box', 'box', 'box')"
                + " RETURNING id", UUID.class);
        String token = ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken();

        UUID primeira = enviarEProcessar(token, FotoDoProdutoIT.png(1400, 900));
        assertThat(VARIANTES).allSatisfy(nome -> assertThat(armazenamento.tamanho(chave(primeira, nome))).isPresent());

        UUID segunda = enviarEProcessar(token, FotoDoProdutoIT.png(500, 500));
        agendador.limparImagens();
        assertThat(VARIANTES).allSatisfy(nome -> {
            assertThat(armazenamento.tamanho(chave(primeira, nome))).as("anterior " + nome).isEmpty();
            assertThat(armazenamento.tamanho(chave(segunda, nome))).as("atual " + nome).isPresent();
        });

        ResponseEntity<String> apagada = http.exchange(rota(), HttpMethod.DELETE,
                new HttpEntity<>(cabecalhos(token)), String.class);
        assertThat(apagada.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        agendador.limparImagens();
        assertThat(VARIANTES).allSatisfy(nome -> assertThat(armazenamento.tamanho(chave(segunda, nome))).isEmpty());
    }

    private UUID enviarEProcessar(String token, byte[] foto) throws Exception {
        ResponseEntity<String> resposta = http.exchange(rota() + "/envio", HttpMethod.POST,
                new HttpEntity<>(Map.of("tipo", "image/png", "bytes", foto.length), cabecalhos(token)), String.class);
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        JsonNode envio = mapeador.readTree(resposta.getBody());
        UUID imagem = UUID.fromString(envio.path("imagemId").asText());

        HttpResponse<String> direto = enviarComoONavegador(envio, foto);
        assertThat(direto.statusCode()).as(direto.body()).isEqualTo(204);

        assertThat(http.exchange(rota() + "/" + imagem + "/confirmar", HttpMethod.POST,
                new HttpEntity<>(cabecalhos(token)), String.class).getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        await().atMost(Duration.ofSeconds(30)).untilAsserted(() -> {
            agendador.processarImagens();
            assertThat(jdbc.queryForObject("SELECT status FROM produto_imagem WHERE id = ?", String.class, imagem))
                    .isEqualTo("PRONTA");
        });
        return imagem;
    }

    /** Campos da politica na ordem recebida, {@code file} por ultimo, sem Authorization. */
    private HttpResponse<String> enviarComoONavegador(JsonNode envio, byte[] foto) throws Exception {
        String fronteira = "----navegador" + UUID.randomUUID();
        var corpo = new ByteArrayOutputStream();
        envio.path("campos").fields().forEachRemaining(campo -> corpo.writeBytes(("--" + fronteira
                + "\r\nContent-Disposition: form-data; name=\"" + campo.getKey() + "\"\r\n\r\n"
                + campo.getValue().asText() + "\r\n").getBytes(StandardCharsets.UTF_8)));
        corpo.writeBytes(("--" + fronteira + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"f.png\""
                + "\r\nContent-Type: image/png\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        corpo.writeBytes(foto);
        corpo.writeBytes(("\r\n--" + fronteira + "--\r\n").getBytes(StandardCharsets.UTF_8));
        return navegador.send(HttpRequest.newBuilder(URI.create(envio.path("url").asText()))
                .header("Content-Type", "multipart/form-data; boundary=" + fronteira)
                .header("Origin", "https://crm.cliente.exemplo")
                .POST(HttpRequest.BodyPublishers.ofByteArray(corpo.toByteArray()))
                .build(), HttpResponse.BodyHandlers.ofString());
    }

    private String chave(UUID imagem, String nome) {
        return "produtos/" + produto + "/" + imagem + "/" + nome;
    }

    private String rota() {
        return "/api/v1/automacao/produtos/" + produto + "/foto";
    }

    private static HttpHeaders cabecalhos(String token) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(token);
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return cabecalhos;
    }
}
