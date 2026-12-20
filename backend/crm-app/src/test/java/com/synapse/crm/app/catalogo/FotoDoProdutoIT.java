package com.synapse.crm.app.catalogo;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ANA;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ATENDENTE;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import javax.imageio.ImageIO;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;

/**
 * Fotos do produto pelo ponto de entrada HTTP e pelo metodo agendado (como o runtime chama), com o storage em
 * memoria: envio → POST direto (simulado) → confirmar → job → {@code PRONTA} com p/m/g; troca de principal e
 * remocao com objetos apagados pela limpeza; conteudo falso → {@code RECUSADA} com motivo; flag desligada → 404;
 * sem permissao → 403.
 *
 * <p>O agendamento automatico fica parado (intervalo de 1 h) e o teste chama o metodo agendado; ele e chamado de
 * novo dentro da espera porque o processamento roda no {@code catalogoImagensExecutor}.
 */
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
            "synapse.catalogo.imagens.intervalo-ms=3600000",
            "synapse.catalogo.imagens.limpeza-intervalo-ms=3600000"
        })
@ActiveProfiles("dev")
@Import(ArmazenamentoDoCatalogoEmMemoria.Config.class)
class FotoDoProdutoIT extends PostgresIT {

    private static final Duration ESPERA = Duration.ofSeconds(30);

    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapeador;
    @Autowired private ArmazenamentoDoCatalogoEmMemoria armazenamento;
    @Autowired private AgendadorDeImagensDoCatalogo agendador;

    private final List<UUID> produtos = new ArrayList<>();
    private String gestor;

    @BeforeEach
    void preparar() {
        armazenamento.limpar();
        flag(true);
        gestor = token(EMAIL_GESTOR, SENHA_GESTOR);
    }

    @AfterEach
    void limpar() {
        flag(false);
        for (UUID produto : produtos) {
            jdbc.update("DELETE FROM produto_evento WHERE produto_id = ?", produto);
            jdbc.update("DELETE FROM produto_imagem WHERE produto_id = ?", produto);
            jdbc.update("DELETE FROM produto WHERE id = ?", produto);
        }
    }

    @Test
    @DisplayName("fluxo completo: envio, confirmar, job → PRONTA com p/m/g, principal no produto e evento FOTO")
    void fluxoCompleto() throws Exception {
        UUID produto = produto();

        JsonNode envio = pedirEnvio(produto, "image/png", png(1600, 1200).length);
        assertThat(envio.path("tamanhoMaximo").asLong()).isEqualTo(5L * 1024 * 1024);
        assertThat(envio.path("tipos")).hasSize(3);
        assertThat(java.time.Instant.parse(envio.path("expiraEm").asText())).as("politica de envio vale 5 min")
                .isBefore(java.time.Instant.now().plus(Duration.ofMinutes(5)).plusSeconds(30));
        assertThat(envio.path("campos").path("Content-Type").asText()).isEqualTo("image/png");
        String chave = envio.path("campos").path("key").asText();
        UUID imagem = UUID.fromString(envio.path("imagemId").asText());
        assertThat(chave).isEqualTo("produtos/" + produto + "/" + imagem + "/original");

        armazenamento.guardar(chave, png(1600, 1200), "image/png");
        ResponseEntity<String> confirmada = confirmar(produto, imagem);
        assertThat(confirmada.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        assertThat(json(confirmada).path("status").asText()).isEqualTo("PROCESSANDO");
        assertThat(json(get(produto, gestor)).path("status").asText()).isEqualTo("PROCESSANDO");

        JsonNode pronta = processarAte(produto, "PRONTA");

        assertThat(pronta.path("imagemId").asText()).isEqualTo(imagem.toString());
        assertThat(pronta.path("largura").asInt()).isEqualTo(1600);
        assertThat(pronta.path("altura").asInt()).isEqualTo(1200);
        assertThat(pronta.path("miniaturaUrl").asText()).contains(ArmazenamentoDoCatalogoEmMemoria.HOST, "/p.webp");
        assertThat(pronta.path("ampliadaUrl").asText()).contains("/g.webp");
        assertThat(jdbc.queryForObject("SELECT imagem_principal_id FROM produto WHERE id = ?", UUID.class, produto))
                .isEqualTo(imagem);
        String miniaturaP = jdbc.queryForObject("SELECT miniaturas->>'p' FROM produto_imagem WHERE id = ?",
                String.class, imagem);
        assertThat(armazenamento.conteudo(miniaturaP)).hasValueSatisfying(objeto ->
                assertThat(objeto.contentType()).isEqualTo("image/webp"));
        assertThat(armazenamento.chaves()).contains(chave, miniaturaP,
                "produtos/" + produto + "/" + imagem + "/m.webp", "produtos/" + produto + "/" + imagem + "/g.webp");
        assertThat(eventosFoto(produto)).isEqualTo(1);
    }

    @Test
    @DisplayName("troca e remocao: a anterior vira REMOVENDO e a limpeza apaga os objetos; DELETE tira a foto")
    void trocaERemocao() throws Exception {
        UUID produto = produto();
        UUID primeira = enviarEProcessar(produto);
        UUID segunda = enviarEProcessar(produto);

        assertThat(jdbc.queryForObject("SELECT imagem_principal_id FROM produto WHERE id = ?", UUID.class, produto))
                .isEqualTo(segunda);
        assertThat(status(primeira)).isEqualTo("REMOVENDO");
        agendador.limparImagens();
        assertThat(armazenamento.chaves()).noneMatch(chave -> chave.contains(primeira.toString()))
                .anyMatch(chave -> chave.contains(segunda.toString()));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto_imagem WHERE id = ?", Integer.class, primeira))
                .isZero();

        ResponseEntity<String> apagada = http.exchange(rota(produto), HttpMethod.DELETE, comToken(gestor), String.class);

        assertThat(apagada.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(jdbc.queryForObject("SELECT imagem_principal_id FROM produto WHERE id = ?", UUID.class, produto))
                .isNull();
        ResponseEntity<String> semFoto = get(produto, gestor);
        assertThat(semFoto.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(json(semFoto).path("codigo").asText()).isEqualTo("CATALOGO_NAO_ENCONTRADO");
        agendador.limparImagens();
        assertThat(armazenamento.chaves()).noneMatch(chave -> chave.startsWith("produtos/" + produto));
        assertThat(eventosFoto(produto)).isEqualTo(3);
    }

    @Test
    @DisplayName("arquivo falso com tipo de imagem: RECUSADA com motivo legivel e original removido")
    void recusada() throws Exception {
        UUID produto = produto();
        byte[] falso = "<html>nao sou foto</html>".getBytes(StandardCharsets.UTF_8);
        JsonNode envio = pedirEnvio(produto, "image/png", falso.length);
        String chave = envio.path("campos").path("key").asText();
        armazenamento.guardar(chave, falso, "image/png");
        confirmar(produto, UUID.fromString(envio.path("imagemId").asText()));

        JsonNode recusada = processarAte(produto, "RECUSADA");

        assertThat(recusada.path("motivo").asText()).isEqualTo("O arquivo não é uma imagem JPG, PNG ou WebP válida.");
        assertThat(recusada.path("miniaturaUrl").isTextual()).isFalse();
        assertThat(armazenamento.chaves()).doesNotContain(chave);
        assertThat(jdbc.queryForObject("SELECT imagem_principal_id FROM produto WHERE id = ?", UUID.class, produto))
                .isNull();
    }

    @Test
    @DisplayName("validacao do envio: tipo fora da lista 415, acima de 5 MB 413, produto inexistente 404, sem envio 400")
    void validacaoDoEnvio() throws Exception {
        UUID produto = produto();

        assertThat(postEnvio(produto, "image/gif", 10).getStatusCode()).isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        assertThat(postEnvio(produto, "image/png", 5L * 1024 * 1024 + 1).getStatusCode())
                .isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE);
        assertThat(postEnvio(UUID.randomUUID(), "image/png", 10).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        JsonNode envio = pedirEnvio(produto, "image/png", 10);
        ResponseEntity<String> semArquivo = confirmar(produto, UUID.fromString(envio.path("imagemId").asText()));
        assertThat(semArquivo.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(json(semArquivo).path("codigo").asText()).isEqualTo("CATALOGO_ENTRADA_INVALIDA");
        assertThat(get(produto, gestor).getStatusCode()).as("AGUARDANDO nao aparece").isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    @DisplayName("teto de envios pendentes: o 6o envio nao confirmado do mesmo produto e 409; outro produto nao e afetado")
    void tetoDeEnviosPendentes() throws Exception {
        UUID produto = produto();
        for (int i = 0; i < 5; i++) {
            pedirEnvio(produto, "image/png", 10);
        }

        ResponseEntity<String> sexto = postEnvio(produto, "image/png", 10);

        assertThat(sexto.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(json(sexto).path("codigo").asText()).isEqualTo("CATALOGO_ENVIOS_DE_FOTO_PENDENTES");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto_imagem WHERE produto_id = ?", Integer.class,
                produto)).isEqualTo(5);
        assertThat(postEnvio(produto(), "image/png", 10).getStatusCode()).isEqualTo(HttpStatus.OK);
    }

    @Test
    @DisplayName("flag desligada: 404 nas rotas e o job nao processa")
    void flagDesligada() throws Exception {
        UUID produto = produto();
        JsonNode envio = pedirEnvio(produto, "image/png", png(40, 40).length);
        armazenamento.guardar(envio.path("campos").path("key").asText(), png(40, 40), "image/png");
        UUID imagem = UUID.fromString(envio.path("imagemId").asText());
        confirmar(produto, imagem);

        flag(false);

        assertThat(get(produto, gestor).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(json(postEnvio(produto, "image/png", 10)).path("codigo").asText())
                .isEqualTo("CATALOGO_CATALOGO_DESLIGADO");
        agendador.processarImagens();
        assertThat(status(imagem)).isEqualTo("PROCESSANDO");
        assertThat(jdbc.queryForObject("SELECT tentativas FROM produto_imagem WHERE id = ?", Integer.class, imagem))
                .isZero();
    }

    @Test
    @DisplayName("sem permissao: atendente recebe 403 em ler e em enviar")
    void semPermissao() {
        UUID produto = produto();
        String atendente = token(EMAIL_ANA, SENHA_ATENDENTE);

        assertThat(get(produto, atendente).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(http.exchange(rota(produto) + "/envio", HttpMethod.POST,
                        new HttpEntity<>(Map.of("tipo", "image/png", "bytes", 10), cabecalhos(atendente)), String.class)
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(http.exchange(rota(produto), HttpMethod.DELETE, comToken(atendente), String.class).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
    }

    // ---- apoio ---------------------------------------------------------------------------

    private UUID enviarEProcessar(UUID produto) throws Exception {
        byte[] foto = png(300, 200);
        JsonNode envio = pedirEnvio(produto, "image/png", foto.length);
        armazenamento.guardar(envio.path("campos").path("key").asText(), foto, "image/png");
        UUID imagem = UUID.fromString(envio.path("imagemId").asText());
        assertThat(confirmar(produto, imagem).getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        await().atMost(ESPERA).untilAsserted(() -> {
            agendador.processarImagens();
            assertThat(status(imagem)).isEqualTo("PRONTA");
        });
        return imagem;
    }

    private JsonNode processarAte(UUID produto, String esperado) {
        JsonNode[] ultimo = new JsonNode[1];
        await().atMost(ESPERA).untilAsserted(() -> {
            agendador.processarImagens();
            ultimo[0] = json(get(produto, gestor));
            assertThat(ultimo[0].path("status").asText()).isEqualTo(esperado);
        });
        return ultimo[0];
    }

    private UUID produto() {
        UUID id = jdbc.queryForObject("INSERT INTO produto (nome, nome_ordem, busca) VALUES"
                + " ('Vidro temperado', 'vidro temperado', 'vidro temperado') RETURNING id", UUID.class);
        produtos.add(id);
        return id;
    }

    private JsonNode pedirEnvio(UUID produto, String tipo, long bytes) throws IOException {
        ResponseEntity<String> resposta = postEnvio(produto, tipo, bytes);
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        return json(resposta);
    }

    private ResponseEntity<String> postEnvio(UUID produto, String tipo, long bytes) {
        return http.exchange(rota(produto) + "/envio", HttpMethod.POST,
                new HttpEntity<>(Map.of("tipo", tipo, "bytes", bytes), cabecalhos(gestor)), String.class);
    }

    private ResponseEntity<String> confirmar(UUID produto, UUID imagem) {
        return http.exchange(rota(produto) + "/" + imagem + "/confirmar", HttpMethod.POST, comToken(gestor),
                String.class);
    }

    private ResponseEntity<String> get(UUID produto, String token) {
        return http.exchange(rota(produto), HttpMethod.GET, comToken(token), String.class);
    }

    private String status(UUID imagem) {
        return jdbc.queryForObject("SELECT status FROM produto_imagem WHERE id = ?", String.class, imagem);
    }

    private int eventosFoto(UUID produto) {
        return jdbc.queryForObject("SELECT count(*) FROM produto_evento WHERE produto_id = ? AND tipo = 'FOTO'",
                Integer.class, produto);
    }

    private static String rota(UUID produto) {
        return "/api/v1/automacao/produtos/" + produto + "/foto";
    }

    private JsonNode json(ResponseEntity<String> resposta) throws IOException {
        return mapeador.readTree(resposta.getBody());
    }

    private static HttpHeaders cabecalhos(String token) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(token);
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return cabecalhos;
    }

    private static HttpEntity<Void> comToken(String token) {
        return new HttpEntity<>(cabecalhos(token));
    }

    private String token(String email, String senha) {
        return ApoioAutenticacao.login(http, email, senha).accessToken();
    }

    private void flag(boolean ligada) {
        jdbc.update("UPDATE feature_flag SET habilitado = ? WHERE chave = 'automacao_produtos'", ligada);
    }

    static byte[] png(int largura, int altura) throws IOException {
        var imagem = new BufferedImage(largura, altura, BufferedImage.TYPE_INT_RGB);
        for (int x = 0; x < largura; x++) {
            for (int y = 0; y < altura; y++) {
                imagem.setRGB(x, y, (x / 8 % 2 == 0) ? 0x2050A0 : 0xE0C040);
            }
        }
        var saida = new ByteArrayOutputStream();
        ImageIO.write(imagem, "png", saida);
        return saida.toByteArray();
    }
}
