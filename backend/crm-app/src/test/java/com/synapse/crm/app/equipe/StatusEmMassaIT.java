package com.synapse.crm.app.equipe;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ADMINISTRADOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ANA;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_SUBGESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ADMINISTRADOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ATENDENTE;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_SUBGESTOR;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;

/** E254: o administrador coloca todos os usuarios num mesmo status, atras da flag gestao.status_em_massa. */
@ExtendWith(OutputCaptureExtension.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@TestPropertySource(properties = "synapse.seguranca.token-interno=e254-token")
class StatusEmMassaIT extends PostgresIT {

    private static final String PREFIXO = "E254-";
    private static final String ROTA = "/api/v1/usuarios/presenca/todos";
    private static final String TOKEN_INTERNO = "e254-token";

    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper mapeador;
    @Autowired private RedisConnectionFactory redis;
    @Autowired private StringRedisTemplate texto;

    private UUID administrador;
    private List<Map<String, Object>> presencasAntes;

    @BeforeEach
    void preparar() {
        administrador = idDe(EMAIL_ADMINISTRADOR);
        presencasAntes = jdbc.queryForList(
                "SELECT id, status_presenca::text AS status, presenca_gestao, presenca_gestao_ate FROM usuario");
        jdbc.update("UPDATE usuario SET status_presenca = 'OFFLINE', presenca_gestao = NULL, presenca_gestao_ate = NULL");
        limparHistorico();
        ferramenta(true);
    }

    @AfterEach
    void restaurar() {
        ferramenta(false);
        presencaAutomatica(false);
        limparHistorico();
        String marcados = " IN (SELECT id FROM usuario WHERE nome LIKE '" + PREFIXO + "%')";
        jdbc.update("DELETE FROM disponibilidade_atendente_ia WHERE atendente_id" + marcados);
        jdbc.update("DELETE FROM usuario WHERE nome LIKE ?", PREFIXO + "%");
        presencasAntes.forEach(linha -> jdbc.update(
                "UPDATE usuario SET status_presenca = CAST(? AS status_presenca), presenca_gestao = ?,"
                        + " presenca_gestao_ate = ? WHERE id = ?",
                linha.get("status"),
                linha.get("presenca_gestao"),
                linha.get("presenca_gestao_ate"),
                linha.get("id")));
    }

    @Test
    void aplicaCadaStatusComContagensHistoricoComAutorEIdempotencia() {
        UUID jaOnline = usuario("JA-ONLINE", "ATENDENTE", "ONLINE");
        usuario("OPERADOR", "OPERADOR", "OFFLINE");
        int total = operacionais();

        JsonNode online = aplicar("ONLINE");

        assertThat(online.path("alterados").asInt()).isEqualTo(total - 1);
        assertThat(online.path("jaEstavam").asInt()).isEqualTo(1);
        assertThat(online.path("ajustesLimpos").asInt()).isZero();
        assertThat(operacionaisEm("ONLINE")).isEqualTo(total);
        assertThat(presencaDe(administrador)).as("o proprio administrador entra").isEqualTo("ONLINE");
        assertThat(historico(jaOnline)).isEmpty();
        assertThat(historico(administrador)).singleElement().satisfies(l -> assertThat(l)
                .containsEntry("estado_anterior", "OFFLINE")
                .containsEntry("estado_novo", "ONLINE")
                .containsEntry("origem", "ADM_MASSA")
                .containsEntry("autor_id", administrador));
        int linhas = linhasDeHistorico();

        JsonNode repetido = aplicar("ONLINE");

        assertThat(repetido.path("alterados").asInt()).isZero();
        assertThat(repetido.path("jaEstavam").asInt()).isEqualTo(total);
        assertThat(linhasDeHistorico()).isEqualTo(linhas);

        assertThat(aplicar("AUSENTE").path("alterados").asInt()).isEqualTo(total);
        assertThat(operacionaisEm("AUSENTE")).isEqualTo(total);
        assertThat(aplicar("OFFLINE").path("alterados").asInt()).isEqualTo(total);
        assertThat(operacionaisEm("OFFLINE")).isEqualTo(total);
    }

    @Test
    void onlineRemovePausaEOfflineVigentesEAPessoaVoltaAoRodizio() {
        UUID emPausa = usuario("PAUSA", "ATENDENTE", "ONLINE");
        UUID offlinePelaGestao = usuario("OFF-GESTAO", "ATENDENTE", "OFFLINE");
        UUID expirado = usuario("EXPIRADO", "ATENDENTE", "OFFLINE");
        UUID onlinePelaGestao = usuario("ON-GESTAO", "ATENDENTE", "OFFLINE");
        ligarParaIa(emPausa);
        ajuste(emPausa, "PAUSA", "1 hour");
        ajuste(offlinePelaGestao, "OFFLINE", "1 hour");
        ajuste(expirado, "PAUSA", "-1 hour");
        ajuste(onlinePelaGestao, "ONLINE", "1 hour");
        assertThat(rodizio()).doesNotContain(emPausa);

        JsonNode resposta = aplicar("ONLINE");

        assertThat(resposta.path("ajustesLimpos").asInt()).isEqualTo(2);
        assertThat(rodizio()).contains(emPausa);
        assertThat(ajusteDe(emPausa)).isNull();
        assertThat(ajusteDe(offlinePelaGestao)).isNull();
        assertThat(ajusteDe(expirado)).isEqualTo("PAUSA");
        assertThat(ajusteDe(onlinePelaGestao)).isEqualTo("ONLINE");
        assertThat(historicoDaGestao(emPausa)).singleElement().satisfies(l -> assertThat(l)
                .containsEntry("estado_anterior", "PAUSA")
                .containsEntry("estado_novo", "REMOVIDO")
                .containsEntry("autor_id", administrador)
                .containsEntry("valido_ate", null));
        assertThat(aplicar("ONLINE").path("ajustesLimpos").asInt()).isZero();
    }

    @Test
    void ausenteEOfflineNaoMexemNosAjustesDaGestao() {
        UUID emPausa = usuario("PAUSA", "ATENDENTE", "ONLINE");
        ajuste(emPausa, "PAUSA", "1 hour");

        assertThat(aplicar("AUSENTE").path("ajustesLimpos").asInt()).isZero();
        assertThat(aplicar("OFFLINE").path("ajustesLimpos").asInt()).isZero();

        assertThat(ajusteDe(emPausa)).isEqualTo("PAUSA");
        assertThat(historicoDaGestao(emPausa)).isEmpty();
    }

    @Test
    void inativosEContasDeTesteNaoSaoAlterados() {
        UUID inativo = usuario("INATIVO", "ATENDENTE", "OFFLINE");
        jdbc.update("UPDATE usuario SET ativo = FALSE WHERE id = ?", inativo);
        UUID teste = contaDeTeste();
        jdbc.update("UPDATE usuario SET status_presenca = 'OFFLINE' WHERE id = ?", teste);
        int total = operacionais();

        JsonNode resposta = aplicar("ONLINE");

        assertThat(resposta.path("alterados").asInt()).isEqualTo(total);
        assertThat(presencaDe(inativo)).isEqualTo("OFFLINE");
        assertThat(presencaDe(teste)).isEqualTo("OFFLINE");
        assertThat(historico(inativo)).isEmpty();
        assertThat(historico(teste)).isEmpty();
    }

    @Test
    void quemNaoEAdministradorRecebe403MesmoSendoGestor() {
        for (String token : List.of(
                token(EMAIL_GESTOR, SENHA_GESTOR),
                token(EMAIL_SUBGESTOR, SENHA_SUBGESTOR),
                token(EMAIL_ANA, SENHA_ATENDENTE))) {
            assertThat(chamar(token, HttpMethod.GET, ROTA, null).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
            assertThat(chamar(token, HttpMethod.POST, ROTA, Map.of("status", "ONLINE")).getStatusCode())
                    .isEqualTo(HttpStatus.FORBIDDEN);
        }

        assertThat(operacionaisEm("OFFLINE")).isEqualTo(operacionais());
        assertThat(linhasDeHistorico()).isZero();
    }

    @Test
    void comAFlagDesligadaAsRotasNaoExistemENadaMuda() {
        ferramenta(false);
        String admin = tokenDoAdmin();

        assertThat(chamar(admin, HttpMethod.GET, ROTA, null).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(chamar(admin, HttpMethod.POST, ROTA, Map.of("status", "ONLINE")).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        assertThat(operacionaisEm("OFFLINE")).isEqualTo(operacionais());
        assertThat(linhasDeHistorico()).isZero();
    }

    @Test
    void resumoContaQuemSeraAlcancadoEDizSeAPresencaAutomaticaEstaLigada() {
        usuario("ONLINE", "ATENDENTE", "ONLINE");
        usuario("AUSENTE", "ATENDENTE", "AUSENTE");
        contaDeTeste();

        JsonNode resumo = corpo(chamar(tokenDoAdmin(), HttpMethod.GET, ROTA, null));

        assertThat(resumo.path("total").asInt()).isEqualTo(operacionais());
        assertThat(resumo.path("online").asInt()).isEqualTo(1);
        assertThat(resumo.path("ausente").asInt()).isEqualTo(1);
        assertThat(resumo.path("offline").asInt()).isEqualTo(operacionais() - 2);
        assertThat(resumo.path("presencaAutomatica").asBoolean()).isFalse();

        presencaAutomatica(true);

        assertThat(corpo(chamar(tokenDoAdmin(), HttpMethod.GET, ROTA, null)).path("presencaAutomatica").asBoolean())
                .isTrue();
    }

    @Test
    void statusDesconhecidoEhRecusadoSemGravarNada() {
        ResponseEntity<String> resposta = chamar(tokenDoAdmin(), HttpMethod.POST, ROTA, Map.of("status", "PAUSA"));

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(linhasDeHistorico()).isZero();
    }

    @Test
    void cadaAlteradoRecebeOAvisoDePresencaEmTempoReal() throws Exception {
        UUID alterado = usuario("AVISADO", "ATENDENTE", "OFFLINE");
        UUID jaOnline = usuario("SEM-AVISO", "ATENDENTE", "ONLINE");
        BlockingQueue<String> avisos = new LinkedBlockingQueue<>();
        RedisMessageListenerContainer escuta = new RedisMessageListenerContainer();
        escuta.setConnectionFactory(redis);
        escuta.afterPropertiesSet();
        escuta.start();
        try {
            escuta.addMessageListener(
                    (mensagem, padrao) -> avisos.add(new String(mensagem.getBody(), StandardCharsets.UTF_8)),
                    new ChannelTopic("synapse:aviso-usuario"));
            // Assinatura assincrona e pub/sub sem reentrega: sonda ate o listener responder antes de provocar.
            String sonda = "{\"usuarioId\":\"" + UUID.randomUUID() + "\",\"tipo\":\"SONDA\",\"eventoId\":\"e254\",\"dados\":{}}";
            await().atMost(Duration.ofSeconds(10)).until(() -> {
                texto.convertAndSend("synapse:aviso-usuario", sonda);
                return !avisos.isEmpty();
            });

            aplicar("ONLINE");

            await().atMost(Duration.ofSeconds(8)).untilAsserted(() -> assertThat(avisadosDePresenca(avisos))
                    .contains(alterado, administrador)
                    .doesNotContain(jaOnline));
        } finally {
            escuta.stop();
            escuta.destroy();
        }
    }

    @Test
    void registraOAutorEAsContagensSemNomes(CapturedOutput saida) {
        usuario("NOME-SECRETO", "ATENDENTE", "OFFLINE");

        aplicar("ONLINE");

        String linha = saida.getAll().lines().filter(l -> l.contains("[PRESENCA_EM_MASSA]")).findFirst().orElseThrow();
        assertThat(linha)
                .contains("autor=" + administrador, "status=ONLINE", "alterados=" + operacionais())
                .doesNotContain(PREFIXO)
                .doesNotContain(EMAIL_ADMINISTRADOR);
    }

    // --- apoio ----------------------------------------------------------------------------------------------------

    private List<UUID> avisadosDePresenca(BlockingQueue<String> avisos) throws Exception {
        List<UUID> ids = new ArrayList<>();
        for (String bruto : avisos) {
            JsonNode aviso = mapeador.readTree(bruto);
            if ("PRESENCA_ALTERADA".equals(aviso.path("tipo").asText())) {
                ids.add(UUID.fromString(aviso.path("usuarioId").asText()));
            }
        }
        return ids;
    }

    private JsonNode aplicar(String status) {
        ResponseEntity<String> resposta = chamar(tokenDoAdmin(), HttpMethod.POST, ROTA, Map.of("status", status));
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        return corpo(resposta);
    }

    private void ferramenta(boolean ligada) {
        jdbc.update("UPDATE feature_flag SET habilitado = ? WHERE chave = 'gestao.status_em_massa'", ligada);
    }

    private void presencaAutomatica(boolean ligada) {
        jdbc.update(
                "UPDATE configuracao_automacao SET valor = ? WHERE chave = 'presenca.automatica'",
                Boolean.toString(ligada));
    }

    private void limparHistorico() {
        jdbc.update("DELETE FROM presenca_historico");
        jdbc.update("DELETE FROM presenca_gestao_historico");
    }

    private int operacionais() {
        return jdbc.queryForObject(
                "SELECT count(*) FROM usuario WHERE ativo AND NOT usuario_teste", Integer.class);
    }

    private int operacionaisEm(String status) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM usuario WHERE ativo AND NOT usuario_teste"
                        + " AND status_presenca = CAST(? AS status_presenca)",
                Integer.class,
                status);
    }

    private int linhasDeHistorico() {
        return jdbc.queryForObject("SELECT count(*) FROM presenca_historico", Integer.class);
    }

    private List<Map<String, Object>> historico(UUID usuario) {
        return jdbc.queryForList(
                "SELECT estado_anterior::text AS estado_anterior, estado_novo::text AS estado_novo, origem, autor_id"
                        + " FROM presenca_historico WHERE usuario_id = ? ORDER BY criado_em, id",
                usuario);
    }

    private List<Map<String, Object>> historicoDaGestao(UUID usuario) {
        return jdbc.queryForList(
                "SELECT estado_anterior, estado_novo, autor_id, valido_ate FROM presenca_gestao_historico"
                        + " WHERE usuario_id = ? ORDER BY id",
                usuario);
    }

    private void ajuste(UUID usuario, String ajuste, String daquiA) {
        jdbc.update(
                "UPDATE usuario SET presenca_gestao = ?, presenca_gestao_ate = now() + CAST(? AS interval)"
                        + " WHERE id = ?",
                ajuste,
                daquiA,
                usuario);
    }

    private String ajusteDe(UUID usuario) {
        return jdbc.queryForObject("SELECT presenca_gestao FROM usuario WHERE id = ?", String.class, usuario);
    }

    private void ligarParaIa(UUID usuario) {
        jdbc.update(
                "INSERT INTO disponibilidade_atendente_ia(atendente_id, disponivel_para_ia) VALUES (?, TRUE)"
                        + " ON CONFLICT (atendente_id) DO UPDATE SET disponivel_para_ia = TRUE",
                usuario);
    }

    private List<UUID> rodizio() {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", TOKEN_INTERNO);
        ResponseEntity<String> resposta = http.exchange(
                "/internal/v1/atendentes/disponiveis", HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);
        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        List<UUID> ids = new ArrayList<>();
        corpo(resposta).forEach(n -> ids.add(UUID.fromString(n.path("usuarioId").asText())));
        return ids;
    }

    private UUID contaDeTeste() {
        ResponseEntity<String> criada = chamar(
                tokenDoAdmin(),
                HttpMethod.POST,
                "/api/v1/usuarios",
                Map.of(
                        "nome", PREFIXO + "TESTE",
                        "email", "teste@e254.invalid",
                        "senha", "Senha-e254-Forte-12345",
                        "papel", "ATENDENTE",
                        "usuarioTeste", true));
        assertThat(criada.getStatusCode()).as(criada.getBody()).isEqualTo(HttpStatus.CREATED);
        return UUID.fromString(corpo(criada).path("id").asText());
    }

    private UUID usuario(String marcador, String papel, String presenca) {
        UUID id = UUID.randomUUID();
        String senha =
                jdbc.queryForObject("SELECT senha_hash FROM usuario WHERE papel = 'GESTOR' LIMIT 1", String.class);
        jdbc.update(
                "INSERT INTO usuario (id,nome,email,senha_hash,papel,status_presenca,ativo)"
                        + " VALUES (?,?,?,?,CAST(? AS papel_usuario),CAST(? AS status_presenca),TRUE)",
                id,
                PREFIXO + marcador,
                id + "@e254.invalid",
                senha,
                papel,
                presenca);
        return id;
    }

    private UUID idDe(String email) {
        return jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, email);
    }

    private String presencaDe(UUID usuario) {
        return jdbc.queryForObject("SELECT status_presenca::text FROM usuario WHERE id = ?", String.class, usuario);
    }

    private String tokenDoAdmin() {
        return token(EMAIL_ADMINISTRADOR, SENHA_ADMINISTRADOR);
    }

    private String token(String email, String senha) {
        return ApoioAutenticacao.login(http, email, senha).accessToken();
    }

    private ResponseEntity<String> chamar(String token, HttpMethod metodo, String rota, Object corpo) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(token);
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(rota, metodo, new HttpEntity<>(corpo, cabecalhos), String.class);
    }

    private JsonNode corpo(ResponseEntity<String> resposta) {
        try {
            return mapeador.readTree(resposta.getBody());
        } catch (Exception erro) {
            throw new IllegalStateException(erro);
        }
    }
}
