package com.synapse.crm.app.observabilidade.sentry;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import jakarta.persistence.EntityManager;

import com.fasterxml.jackson.databind.JsonNode;
import io.sentry.Sentry;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.slf4j.bridge.SLF4JBridgeHandler;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.bind.annotation.ResponseBody;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.mvc.method.RequestMappingInfo;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

import com.synapse.crm.app.PostgresIT;

/**
 * Teste do vazamento com o CRM de pe: requisicao HTTP, Hibernate e Postgres reais, dado pessoal em todo lugar, e a
 * leitura do que sairia para o Sentry. O contexto e descartado no fim: o DSN daqui nao pode sobrar em outra suite.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@DirtiesContext
class SentryCapturaIT extends PostgresIT {

    private static final Logger log = LoggerFactory.getLogger(SentryCapturaIT.class);
    private static final ServidorSentryFalso SERVIDOR = ServidorSentryFalso.queResponde();

    private static final String NOME = "Joaquina Vazamento";
    private static final String TELEFONE = "5561988887777";
    private static final String CPF = "98765432100";
    private static final String EMAIL = "joaquina@paciente.test";
    private static final String CONVERSA = "estou com dor no peito";
    private static final String TOKEN = "tokenSecretoDeTeste";
    private static final String ID = "7f3c9a52-1b1d-4a55-9c1e-0d5b6a7e8f90";
    private static final String CAMINHO = "/api/v1/auth/teste-do-sentry/";

    @Autowired
    private TestRestTemplate http;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private EntityManager entidades;
    @Autowired
    private PlatformTransactionManager transacoes;
    @Autowired
    @Qualifier("requestMappingHandlerMapping") private RequestMappingHandlerMapping rotas;

    private int eventosAntes;

    @DynamicPropertySource
    static void ligarOSentryFalso(DynamicPropertyRegistry registro) {
        registro.add("synapse.sentry.dsn", SERVIDOR::dsn);
        registro.add("synapse.sentry.ambiente", () -> "teste");
        registro.add("synapse.sentry.versao", () -> "abc1234");
        // Sem supressao: um evento duplicado precisa aparecer aqui, e nao ser escondido pela cota.
        registro.add("synapse.sentry.intervalo-de-repeticao", () -> "1ns");
        registro.add("synapse.sentry.limite-por-hora", () -> "1000");
        registro.add("synapse.sentry.limite-por-dia", () -> "1000");
    }

    @AfterAll
    static void fecharServidor() {
        SERVIDOR.close();
    }

    /**
     * Na suite completa, subir este contexto expulsa um antigo do cache do Spring, e o fechamento dele remove da JVM a
     * ponte por onde o log do Tomcat chega ao Logback. Em producao ha um contexto so.
     */
    @BeforeEach
    void religarOLogDoTomcat() {
        if (!SLF4JBridgeHandler.isInstalled()) {
            SLF4JBridgeHandler.install();
        }
    }

    @BeforeEach
    void contarOsEventosAnteriores() {
        eventosAntes = eventos().size();
    }

    @Test
    void requisicaoComErro500GeraUmEventoSemNenhumDadoDoCliente() throws Exception {
        rota("excecao", "lancarComDadosEmTudo");

        assertThat(chamar("excecao")).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);

        JsonNode evento = unicoEventoNovo();
        // O Tomcat registra so a causa raiz; as externas ficam no log do servidor.
        assertThat(evento.path("exception").path("values").findValuesAsText("type")).containsExactly("RuntimeException");
        assertThat(evento.path("exception").toString()).contains("lancarComDadosEmTudo");
        assertThat(evento.path("environment").asText()).isEqualTo("teste");
        assertQueNadaVazou();
    }

    @Test
    void chaveUnicaDoPostgresGeraUmEventoSoComOSqlState() throws Exception {
        comTabelaDeTeste(() -> {
            rota("chave-unica", "violarChaveUnica");

            assertThat(chamar("chave-unica")).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        });

        assertThat(unicoEventoNovo().path("tags").path(MontadorDeEvento.TAG_SQLSTATE).asText()).isEqualTo("23505");
        assertQueNadaVazou();
    }

    @Test
    void logDeErroComDadosNosParametrosENoMdcNaoVaza() {
        MDC.put("telefone", TELEFONE);
        try {
            log.error("falha ao enviar para {} ({}): {}", NOME, TELEFONE, CONVERSA, new IllegalStateException(EMAIL));
        } finally {
            MDC.clear();
        }

        unicoEventoNovo();
        assertQueNadaVazou();
    }

    @Test
    void erro4xxERegraDeNegocioNaoGeramEvento() throws Exception {
        comTabelaDeTeste(() -> {
            rota("regra", "tratarChaveUnicaComoConflito");
            assertThat(chamar("regra")).isEqualTo(HttpStatus.CONFLICT);
        });
        assertThat(http.getForEntity("/api/v1/atendimentos", String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        HttpHeaders json = new HttpHeaders();
        json.setContentType(MediaType.APPLICATION_JSON);
        assertThat(http.postForEntity("/api/v1/auth/login", new HttpEntity<>("{quebrado", json), String.class)
                .getStatusCode().is4xxClientError()).isTrue();

        Sentry.flush(5_000);
        assertThat(eventos()).hasSize(eventosAntes);
    }

    @ResponseBody
    public String lancarComDadosEmTudo(@PathVariable String id, @RequestBody String corpo) {
        MDC.put("lead", TELEFONE);
        throw new IllegalStateException("falha com " + NOME + " " + corpo,
                new IllegalArgumentException("cpf " + CPF + " id " + id, new RuntimeException(EMAIL + " " + TOKEN)));
    }

    @ResponseBody
    public String violarChaveUnica(@PathVariable String id, @RequestBody String corpo) {
        inserirTelefone();
        inserirTelefone();
        return "nao chega aqui";
    }

    @ResponseBody
    public String tratarChaveUnicaComoConflito(@PathVariable String id, @RequestBody String corpo) {
        try {
            return violarChaveUnica(id, corpo);
        } catch (DataAccessException | jakarta.persistence.PersistenceException repetido) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "telefone repetido", repetido);
        }
    }

    /** Pelo Hibernate, e nao por JDBC puro: e ele que loga o texto do banco por conta propria. */
    private void inserirTelefone() {
        new TransactionTemplate(transacoes).executeWithoutResult(estado -> entidades
                .createNativeQuery("INSERT INTO teste_do_sentry (telefone) VALUES (:telefone)")
                .setParameter("telefone", TELEFONE)
                .executeUpdate());
    }

    private void comTabelaDeTeste(AcaoQueLanca acao) throws Exception {
        jdbc.execute("CREATE TABLE teste_do_sentry (telefone text UNIQUE)");
        try {
            acao.executar();
        } finally {
            jdbc.execute("DROP TABLE teste_do_sentry");
        }
    }

    /** Registrada a mao: um {@code @RestController} de teste entraria no component-scan das outras suites. */
    private void rota(String nome, String metodo) throws NoSuchMethodException {
        RequestMappingInfo caminho = RequestMappingInfo.paths(CAMINHO + nome + "/{id}")
                .methods(RequestMethod.POST)
                .options(rotas.getBuilderConfiguration())
                .build();
        rotas.registerMapping(caminho, this, getClass().getMethod(metodo, String.class, String.class));
    }

    private HttpStatusCode chamar(String nome) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setContentType(MediaType.TEXT_PLAIN);
        cabecalhos.set("X-Paciente", NOME);
        cabecalhos.set("Cookie", "sessao=" + TOKEN);
        return http.postForEntity(CAMINHO + nome + "/" + ID + "?cpf={cpf}&email={email}",
                new HttpEntity<>(CONVERSA, cabecalhos), String.class, Map.of("cpf", CPF, "email", EMAIL)).getStatusCode();
    }

    private JsonNode unicoEventoNovo() {
        await().atMost(Duration.ofSeconds(10)).until(() -> eventos().size() > eventosAntes);
        Sentry.flush(5_000);
        assertThat(eventos()).hasSize(eventosAntes + 1);
        return eventos().getLast();
    }

    private static List<JsonNode> eventos() {
        return SERVIDOR.eventos();
    }

    private static void assertQueNadaVazou() {
        assertThat(SERVIDOR.tudoQueSaiu()).doesNotContain(NOME, "Joaquina", TELEFONE, "88887777", CPF, EMAIL,
                "paciente", CONVERSA, "dor no peito", TOKEN, ID, "teste-do-sentry", "teste_do_sentry", "already exists");
    }

    private interface AcaoQueLanca {
        void executar() throws Exception;
    }
}
