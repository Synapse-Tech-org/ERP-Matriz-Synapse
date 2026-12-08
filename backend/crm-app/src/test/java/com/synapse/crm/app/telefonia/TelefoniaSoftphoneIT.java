package com.synapse.crm.app.telefonia;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ANA;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_BRUNO;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_SUBGESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ATENDENTE;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_SUBGESTOR;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.io.ClassPathResource;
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

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;
import com.synapse.crm.equipe.application.permissao.ResolvedorDePermissoesEfetivas;

/**
 * Telefonia, fase 1 (E239), contra um servidor falso no lugar da FS PBX. Nada aqui toca a central real: a URL
 * aponta para 127.0.0.1 e a senha e o token sao valores inventados para este teste.
 *
 * <p>O servidor falso segue o contrato da documentacao oficial da API v1 (nemerald-voip/fspbx,
 * documentation/docs/api/v1): list-extensions com cursor {@code starting_after}/{@code has_more},
 * retrieve-an-extension e retrieve-sip-credentials.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@ExtendWith(OutputCaptureExtension.class)
class TelefoniaSoftphoneIT extends PostgresIT {

    static final String DOMINIO = "6f1c2b9e-0d4a-4c7e-9a51-3b2f8e7d1c00";
    /** Valores falsos, so deste teste. Se aparecerem em log ou auditoria, o teste falha. */
    static final String TOKEN_FALSO = "token-falso-fspbx-e239-it";
    static final String SENHA_FALSA = "senha-sip-falsa-e239-it";
    static final String DOMINIO_DA_CONTA = "pabx.exemplo.test";

    static final UUID RAMAL_ANA = UUID.fromString("00000000-0000-4000-8000-000000000201");
    static final UUID RAMAL_DESABILITADO = UUID.fromString("00000000-0000-4000-8000-000000000202");
    static final UUID RAMAL_BRUNO = UUID.fromString("00000000-0000-4000-8000-000000000203");
    static final UUID RAMAL_SUSPENSO = UUID.fromString("00000000-0000-4000-8000-000000000204");
    static final UUID RAMAL_SUBGESTOR = UUID.fromString("00000000-0000-4000-8000-000000000205");
    static final UUID RAMAL_INEXISTENTE = UUID.fromString("00000000-0000-4000-8000-000000000299");

    static final CentralFalsa CENTRAL = new CentralFalsa();

    @DynamicPropertySource
    static void configurar(DynamicPropertyRegistry r) {
        r.add("synapse.telefonia.fspbx-url-base", CENTRAL::url);
        r.add("synapse.telefonia.fspbx-domain-uuid", () -> DOMINIO);
        r.add("synapse.telefonia.fspbx-token", () -> TOKEN_FALSO);
        r.add("synapse.telefonia.sip-wss-url", () -> "wss://" + DOMINIO_DA_CONTA + ":7443");
        r.add("synapse.telefonia.sip-dominio", () -> DOMINIO_DA_CONTA);
        r.add("synapse.telefonia.ice-servers", () -> "[{\"urls\":\"stun:stun.exemplo.test:3478\"}]");
        // Os testes de erro forcam 401/403/5xx de proposito: o circuito nao pode abrir no meio da classe.
        r.add("synapse.telefonia.circuito-minimo", () -> "1000");
    }

    @AfterAll
    static void fecharCentral() {
        CENTRAL.fechar();
    }

    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper json;
    @Autowired private ResolvedorDePermissoesEfetivas permissoes;

    private String tokenGestor;
    private String tokenAna;
    private String tokenBruno;
    private UUID ana;
    private UUID bruno;
    private UUID subgestor;

    @BeforeEach
    void preparar() {
        limpar();
        jdbc.update("UPDATE feature_flag SET habilitado = TRUE WHERE chave = 'telefonia'");
        await().atMost(Duration.ofSeconds(3)).until(() -> permissoes.flagsHabilitadas().contains("telefonia"));
        tokenGestor = ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken();
        tokenAna = ApoioAutenticacao.login(http, EMAIL_ANA, SENHA_ATENDENTE).accessToken();
        tokenBruno = ApoioAutenticacao.login(http, EMAIL_BRUNO, SENHA_ATENDENTE).accessToken();
        ana = idDe(EMAIL_ANA);
        bruno = idDe(EMAIL_BRUNO);
        subgestor = idDe(EMAIL_SUBGESTOR);
    }

    @AfterEach
    void limpar() {
        jdbc.update("DELETE FROM ramal_do_usuario");
        jdbc.update("UPDATE feature_flag SET habilitado = FALSE WHERE chave = 'telefonia'");
        CENTRAL.limpar();
    }

    // --- vinculo de ramal ----------------------------------------------------------------------------------

    @Test
    @DisplayName("GESTOR lista os ramais da central percorrendo o cursor, com Bearer e o domain_uuid configurado")
    void listaRamaisPeloCursor() throws Exception {
        jdbc.update("INSERT INTO ramal_do_usuario (usuario_id, extension_uuid, ramal) VALUES (?, ?, '201')", ana, RAMAL_ANA);

        ResponseEntity<String> resposta = chamar(tokenGestor, HttpMethod.GET, "/api/v1/telefonia/ramais-da-central", null);

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode ramais = json.readTree(resposta.getBody()).path("ramais");
        assertThat(ramais).hasSize(5);
        assertThat(ramais.get(0).path("ramal").asText()).isEqualTo("201");
        assertThat(ramais.get(0).path("vinculadoA").asText()).isEqualTo(ana.toString());
        assertThat(ramais.get(1).path("habilitado").asBoolean()).isFalse();
        assertThat(ramais.get(3).path("suspenso").asBoolean()).isTrue();
        assertThat(CENTRAL.recebidas).hasSize(2);
        assertThat(CENTRAL.recebidas.get(0).caminho())
                .isEqualTo("/api/v1/domains/" + DOMINIO + "/extensions?limit=100");
        assertThat(CENTRAL.recebidas.get(1).caminho()).endsWith("&starting_after=" + RAMAL_BRUNO);
        assertThat(CENTRAL.recebidas).allSatisfy(r -> assertThat(r.autorizacao()).isEqualTo("Bearer " + TOKEN_FALSO));
    }

    @Test
    @DisplayName("ATENDENTE nao lista ramais nem vincula: e gestao da equipe")
    void atendenteNaoGerenciaRamal() {
        assertThat(chamar(tokenAna, HttpMethod.GET, "/api/v1/telefonia/ramais-da-central", null).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(vincular(tokenAna, ana, RAMAL_ANA).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(CENTRAL.recebidas).isEmpty();
    }

    @Test
    @DisplayName("PUT confere o ramal na central, grava o vinculo e audita sem segredo; DELETE remove")
    void vinculaEDesvincula() throws Exception {
        ResponseEntity<String> vinculado = vincular(tokenGestor, ana, RAMAL_ANA);

        assertThat(vinculado.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(json.readTree(vinculado.getBody()).path("ramal").asText()).isEqualTo("201");
        assertThat(jdbc.queryForObject("SELECT ramal FROM ramal_do_usuario WHERE usuario_id = ?", String.class, ana))
                .isEqualTo("201");
        assertThat(CENTRAL.recebidas).extracting(Recebida::caminho)
                .containsExactly("/api/v1/domains/" + DOMINIO + "/extensions/" + RAMAL_ANA);
        String auditoria = await().atMost(Duration.ofSeconds(3)).until(
                () -> ultimaAuditoria("VINCULAR_RAMAL_AO_USUARIO", ana), a -> a != null);
        assertThat(auditoria).contains(RAMAL_ANA.toString()).doesNotContain(TOKEN_FALSO).doesNotContain(SENHA_FALSA);

        assertThat(chamar(tokenGestor, HttpMethod.DELETE, "/api/v1/telefonia/usuarios/" + ana + "/ramal", null)
                        .getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM ramal_do_usuario WHERE usuario_id = ?", Integer.class, ana))
                .isZero();
    }

    @Test
    @DisplayName("um ramal pertence a um usuario so: vincular o ramal da Ana ao Bruno da 409")
    void vinculoUnicoPorRamal() {
        assertThat(vincular(tokenGestor, ana, RAMAL_ANA).getStatusCode()).isEqualTo(HttpStatus.OK);

        ResponseEntity<String> conflito = vincular(tokenGestor, bruno, RAMAL_ANA);

        assertThat(conflito.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(motivo(conflito)).isEqualTo("RAMAL_JA_VINCULADO");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM ramal_do_usuario WHERE usuario_id = ?", Integer.class, bruno))
                .isZero();
    }

    @Test
    @DisplayName("ramal desabilitado, suspenso ou inexistente na central e recusado e nada e gravado")
    void ramalIndisponivelRecusado() {
        ResponseEntity<String> desabilitado = vincular(tokenGestor, ana, RAMAL_DESABILITADO);
        ResponseEntity<String> suspenso = vincular(tokenGestor, ana, RAMAL_SUSPENSO);
        ResponseEntity<String> inexistente = vincular(tokenGestor, ana, RAMAL_INEXISTENTE);

        assertThat(desabilitado.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(motivo(desabilitado)).isEqualTo("RAMAL_INDISPONIVEL");
        assertThat(suspenso.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(motivo(suspenso)).isEqualTo("RAMAL_INDISPONIVEL");
        assertThat(inexistente.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(motivo(inexistente)).isEqualTo("RAMAL_NAO_ENCONTRADO_NA_CENTRAL");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM ramal_do_usuario", Integer.class)).isZero();
    }

    @Test
    @DisplayName("401, 403, dominio inexistente e 5xx da central viram motivos sanitizados, sem corpo da central")
    void errosDaCentralMapeados() {
        assertThat(listarComCentralRespondendo(401)).containsExactly("502", "CENTRAL_RECUSOU_ACESSO");
        assertThat(listarComCentralRespondendo(403)).containsExactly("502", "CENTRAL_RECUSOU_ACESSO");
        assertThat(listarComCentralRespondendo(404)).containsExactly("502", "CENTRAL_RECUSOU_ACESSO");
        assertThat(listarComCentralRespondendo(500)).containsExactly("503", "CENTRAL_INDISPONIVEL");
        assertThat(listarComCentralRespondendo(503)).containsExactly("503", "CENTRAL_INDISPONIVEL");
    }

    @Test
    @DisplayName("flag desligada: rotas de ramal 404 e credencial 403, sem tocar a central")
    void flagDesligada() {
        jdbc.update("UPDATE feature_flag SET habilitado = FALSE WHERE chave = 'telefonia'");
        await().atMost(Duration.ofSeconds(3)).until(() -> !permissoes.flagsHabilitadas().contains("telefonia"));
        jdbc.update("INSERT INTO ramal_do_usuario (usuario_id, extension_uuid, ramal) VALUES (?, ?, '201')", ana, RAMAL_ANA);

        ResponseEntity<String> ramais = chamar(tokenGestor, HttpMethod.GET, "/api/v1/telefonia/ramais-da-central", null);

        assertThat(ramais.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(motivo(ramais)).isEqualTo("TELEFONIA_DESLIGADA");
        assertThat(softphone(tokenAna).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(CENTRAL.recebidas).isEmpty();
    }

    // --- credencial do softphone ---------------------------------------------------------------------------

    @Test
    @DisplayName("credencial do proprio ramal: no-store, domain=public vira o dominio da conta, senha fora de log e auditoria")
    void credencialDoProprioRamal(CapturedOutput saida) throws Exception {
        jdbc.update("INSERT INTO ramal_do_usuario (usuario_id, extension_uuid, ramal) VALUES (?, ?, '201')", ana, RAMAL_ANA);

        // Parametros vindos do cliente sao ignorados: o ramal sai so do usuario autenticado.
        ResponseEntity<String> resposta = chamar(tokenAna, HttpMethod.GET,
                "/api/v1/telefonia/softphone?usuarioId=" + bruno + "&extension_uuid=" + RAMAL_BRUNO, null);

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(resposta.getHeaders().getCacheControl()).contains("no-store").contains("private");
        assertThat(resposta.getHeaders().getPragma()).isEqualTo("no-cache");
        JsonNode corpo = json.readTree(resposta.getBody());
        assertThat(corpo.path("ramal").asText()).isEqualTo("201");
        assertThat(corpo.path("usuarioSip").asText()).isEqualTo("201");
        assertThat(corpo.path("senhaSip").asText()).isEqualTo(SENHA_FALSA);
        assertThat(corpo.path("dominioSip").asText()).isEqualTo(DOMINIO_DA_CONTA);
        assertThat(corpo.path("wssUrl").asText()).isEqualTo("wss://" + DOMINIO_DA_CONTA + ":7443");
        assertThat(corpo.path("iceServers").get(0).path("urls").get(0).asText()).isEqualTo("stun:stun.exemplo.test:3478");
        assertThat(corpo.path("modoDeGravacao").asText()).isEqualTo("desligada");
        assertThat(CENTRAL.recebidas).extracting(Recebida::caminho)
                .containsExactly("/api/v1/domains/" + DOMINIO + "/extensions/" + RAMAL_ANA + "/sip-credentials");

        await().atMost(Duration.ofSeconds(3)).until(
                () -> jdbc.queryForObject("SELECT count(*) FROM audit_log WHERE acao = 'OBTER_CREDENCIAL_DO_SOFTPHONE'"
                        + " AND ator_id = ?", Integer.class, ana) > 0);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM audit_log WHERE coalesce(dados_antes::text, '') LIKE ?"
                + " OR coalesce(dados_depois::text, '') LIKE ?", Integer.class, "%" + SENHA_FALSA + "%",
                "%" + SENHA_FALSA + "%")).isZero();
        // A captura funciona (a linha da operacao esta la), e nela nao ha senha nem token.
        assertThat(saida.getAll()).contains("TELEFONIA_FSPBX operacao=CREDENCIAL_SIP http=200");
        assertThat(saida.getAll()).doesNotContain(SENHA_FALSA).doesNotContain(TOKEN_FALSO);
    }

    @Test
    @DisplayName("cada um recebe so a credencial do proprio ramal; dominio explicito da central e respeitado")
    void cadaUmSoOProprioRamal() throws Exception {
        jdbc.update("INSERT INTO ramal_do_usuario (usuario_id, extension_uuid, ramal) VALUES (?, ?, '203')", bruno, RAMAL_BRUNO);

        JsonNode corpo = json.readTree(softphone(tokenBruno).getBody());

        assertThat(corpo.path("ramal").asText()).isEqualTo("203");
        assertThat(corpo.path("dominioSip").asText()).isEqualTo("outro.exemplo.test");
        assertThat(CENTRAL.recebidas).extracting(Recebida::caminho)
                .containsExactly("/api/v1/domains/" + DOMINIO + "/extensions/" + RAMAL_BRUNO + "/sip-credentials");
    }

    @Test
    @DisplayName("sem ramal vinculado: 404 SEM_RAMAL e a central nem e consultada")
    void semRamal() {
        ResponseEntity<String> resposta = softphone(tokenGestor);

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(motivo(resposta)).isEqualTo("SEM_RAMAL");
        assertThat(CENTRAL.recebidas).isEmpty();
    }

    @Test
    @DisplayName("10 credenciais por minuto por usuario; a 11a e 429 com Retry-After")
    void limiteDeTaxa() {
        jdbc.update("INSERT INTO ramal_do_usuario (usuario_id, extension_uuid, ramal) VALUES (?, ?, '205')",
                subgestor, RAMAL_SUBGESTOR);
        String token = ApoioAutenticacao.login(http, EMAIL_SUBGESTOR, SENHA_SUBGESTOR).accessToken();

        for (int i = 0; i < 10; i++) {
            assertThat(softphone(token).getStatusCode()).isEqualTo(HttpStatus.OK);
        }
        ResponseEntity<String> excedeu = softphone(token);

        assertThat(excedeu.getStatusCode()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
        assertThat(motivo(excedeu)).isEqualTo("LIMITE_DE_REQUISICOES");
        assertThat(excedeu.getHeaders().getFirst(HttpHeaders.RETRY_AFTER)).isEqualTo("60");
        assertThat(CENTRAL.recebidas).hasSize(10);
    }

    // --- migration -----------------------------------------------------------------------------------------

    @Test
    @DisplayName("V138: reaplicar o INSERT da flag nao duplica nem desliga uma flag ja ligada")
    void flagDaMigrationIdempotente() throws IOException {
        String migration = new ClassPathResource("db/migration/V138__telefonia_ramal_do_usuario.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        // Comentarios saem antes de separar as instrucoes: o cabecalho da migration tem ';' em texto livre.
        String insertDaFlag = Arrays.stream(semComentarios(migration).split(";"))
                .map(String::strip)
                .filter(s -> s.startsWith("INSERT INTO feature_flag"))
                .findFirst()
                .orElseThrow();

        jdbc.execute(insertDaFlag);
        jdbc.execute(insertDaFlag);

        assertThat(jdbc.queryForObject("SELECT count(*) FROM feature_flag WHERE chave = 'telefonia'", Integer.class))
                .isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT habilitado FROM feature_flag WHERE chave = 'telefonia'", Boolean.class))
                .isTrue();
    }

    // --- apoio ---------------------------------------------------------------------------------------------

    private List<String> listarComCentralRespondendo(int status) {
        CENTRAL.forcar = status;
        try {
            ResponseEntity<String> resposta =
                    chamar(tokenGestor, HttpMethod.GET, "/api/v1/telefonia/ramais-da-central", null);
            assertThat(resposta.getBody()).doesNotContain("corpo-privado-da-central");
            return List.of(String.valueOf(resposta.getStatusCode().value()), motivo(resposta));
        } finally {
            CENTRAL.forcar = 0;
        }
    }

    private ResponseEntity<String> vincular(String token, UUID usuario, UUID ramal) {
        return chamar(token, HttpMethod.PUT, "/api/v1/telefonia/usuarios/" + usuario + "/ramal",
                Map.of("extensionUuid", ramal.toString()));
    }

    private ResponseEntity<String> softphone(String token) {
        return chamar(token, HttpMethod.GET, "/api/v1/telefonia/softphone", null);
    }

    private ResponseEntity<String> chamar(String token, HttpMethod metodo, String caminho, Object corpo) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        headers.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(caminho, metodo, new HttpEntity<>(corpo, headers), String.class);
    }

    private String motivo(ResponseEntity<String> resposta) {
        try {
            return json.readTree(resposta.getBody()).path("motivo").asText(null);
        } catch (IOException ilegivel) {
            return null;
        }
    }

    private String ultimaAuditoria(String acao, UUID entidade) {
        return jdbc.query("SELECT dados_depois::text FROM audit_log WHERE acao = ? AND entidade_id = ?"
                        + " ORDER BY criado_em DESC LIMIT 1",
                (linha, i) -> linha.getString(1), acao, entidade).stream().findFirst().orElse(null);
    }

    private UUID idDe(String email) {
        return jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, email);
    }

    private static String semComentarios(String sql) {
        return Arrays.stream(sql.split("\n"))
                .filter(linha -> !linha.strip().startsWith("--"))
                .reduce("", (a, b) -> a + b + "\n")
                .strip();
    }

    record Recebida(String caminho, String autorizacao) {}

    /** FS PBX falsa em 127.0.0.1, com as respostas no formato da documentacao oficial da API v1. */
    static final class CentralFalsa {

        private static final String RAIZ = "/api/v1/domains/" + DOMINIO + "/extensions";
        private static final String CREDENCIAIS = "/sip-credentials";

        final List<Recebida> recebidas = new CopyOnWriteArrayList<>();
        volatile int forcar;
        private final HttpServer servidor;
        private final ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor();

        CentralFalsa() {
            try {
                servidor = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
                servidor.setExecutor(executor);
                servidor.createContext("/api/v1/domains/", this::responder);
                servidor.start();
            } catch (IOException e) {
                throw new IllegalStateException(e);
            }
        }

        String url() {
            return "http://127.0.0.1:" + servidor.getAddress().getPort();
        }

        void limpar() {
            recebidas.clear();
            forcar = 0;
        }

        void fechar() {
            servidor.stop(0);
            executor.close();
        }

        private void responder(HttpExchange troca) throws IOException {
            try (troca) {
                String caminho = troca.getRequestURI().getRawPath();
                String consulta = troca.getRequestURI().getRawQuery();
                recebidas.add(new Recebida(caminho + (consulta == null ? "" : "?" + consulta),
                        troca.getRequestHeaders().getFirst("Authorization")));
                if (forcar != 0) {
                    enviar(troca, forcar, erroForcado(forcar));
                } else if (caminho.equals(RAIZ)) {
                    boolean segunda = consulta != null && consulta.contains("starting_after");
                    enviar(troca, 200, segunda ? pagina2() : pagina1());
                } else if (caminho.startsWith(RAIZ + "/") && caminho.endsWith(CREDENCIAIS)) {
                    String id = caminho.substring(RAIZ.length() + 1, caminho.length() - CREDENCIAIS.length());
                    enviar(troca, 200, credencial(UUID.fromString(id)));
                } else if (caminho.startsWith(RAIZ + "/")) {
                    String ramal = ramal(UUID.fromString(caminho.substring(RAIZ.length() + 1)));
                    enviar(troca, ramal == null ? 404 : 200, ramal == null
                            ? "{\"error\":{\"type\":\"invalid_request_error\",\"message\":\"Extension not found\"}}"
                            : ramal);
                } else {
                    enviar(troca, 404, "{}");
                }
            }
        }

        private static String erroForcado(int status) {
            return status == 404
                    ? "{\"error\":{\"type\":\"invalid_request_error\",\"message\":\"Domain not found\","
                            + "\"param\":\"domain_uuid\"},\"detalhe\":\"corpo-privado-da-central\"}"
                    : "{\"error\":{\"message\":\"corpo-privado-da-central\"}}";
        }

        private static String pagina1() {
            return "{\"object\":\"list\",\"has_more\":true,\"data\":[" + ramal(RAMAL_ANA) + ","
                    + ramal(RAMAL_DESABILITADO) + "," + ramal(RAMAL_BRUNO) + "]}";
        }

        private static String pagina2() {
            return "{\"object\":\"list\",\"has_more\":false,\"data\":[" + ramal(RAMAL_SUSPENSO) + ","
                    + ramal(RAMAL_SUBGESTOR) + "]}";
        }

        private static String ramal(UUID id) {
            String numero = numero(id);
            if (numero == null) return null;
            boolean habilitado = !id.equals(RAMAL_DESABILITADO);
            boolean suspenso = id.equals(RAMAL_SUSPENSO);
            return "{\"extension_uuid\":\"" + id + "\",\"object\":\"extension\",\"domain_uuid\":\"" + DOMINIO
                    + "\",\"extension\":\"" + numero + "\",\"name_formatted\":\"Ramal " + numero
                    + "\",\"enabled\":" + habilitado + ",\"suspended\":" + suspenso + ",\"do_not_disturb\":false}";
        }

        private static String credencial(UUID id) {
            // O ramal do Bruno devolve dominio explicito; os demais, "public" (a doc manda usar o da conta).
            String dominio = id.equals(RAMAL_BRUNO) ? "outro.exemplo.test" : "public";
            return "{\"extension_uuid\":\"" + id + "\",\"object\":\"sip_credentials\",\"domain_uuid\":\"" + DOMINIO
                    + "\",\"extension\":\"" + numero(id) + "\",\"password\":\"" + SENHA_FALSA
                    + "\",\"domain\":\"" + dominio + "\"}";
        }

        private static String numero(UUID id) {
            if (id.equals(RAMAL_ANA)) return "201";
            if (id.equals(RAMAL_DESABILITADO)) return "202";
            if (id.equals(RAMAL_BRUNO)) return "203";
            if (id.equals(RAMAL_SUSPENSO)) return "204";
            if (id.equals(RAMAL_SUBGESTOR)) return "205";
            return null;
        }

        private static void enviar(HttpExchange troca, int status, String corpo) throws IOException {
            byte[] bytes = corpo.getBytes(StandardCharsets.UTF_8);
            troca.getResponseHeaders().add("Content-Type", "application/json");
            troca.sendResponseHeaders(status, bytes.length);
            troca.getResponseBody().write(bytes);
        }
    }
}
