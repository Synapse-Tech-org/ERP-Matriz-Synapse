package com.synapse.crm.app.atendimento;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

import javax.sql.DataSource;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.awaitility.Awaitility;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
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
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;
import com.synapse.crm.atendimento.application.VinculoDoLeadRepositorio;
import com.synapse.crm.atendimento.application.filahumano.LeituraDaFilaAguardandoHumano;
import com.synapse.crm.atendimento.infrastructure.filahumano.AgendadorDaFilaAguardandoHumano;
import com.synapse.crm.equipe.application.disponibilidade.AtendenteDisponivelRepositorio;
import com.synapse.crm.equipe.application.disponibilidade.EscopoDoRodizio;
import com.synapse.crm.equipe.domain.disponibilidade.AtendenteDisponivelParaIa;
import com.synapse.crm.sharedkernel.identidade.ContextoDeServico;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * E242: ferias e substituto na distribuicao. R1 e R2 formam o rodizio; CIR fica fora dele
 * ({@code disponivel_para_ia = false}) e recebe por transferencia direta.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@TestPropertySource(
        properties = {
            "synapse.seguranca.token-interno=e242-ferias-token",
            "synapse.canal.whatsapp.provedor=fake"
        })
class FeriasNaDistribuicaoIT extends PostgresIT {

    private static final String TOKEN = "e242-ferias-token";
    private static final String PREFIXO = "E242F-";
    private static final String CHAVE = "ia.distribuicao.ferias_substituicao";
    private static final String CHAVE_FILA = "ia.distribuicao.fila_aguardando_humano";
    private static final String CHAVE_VINCULADO = "ia.distribuicao.atendente_vinculado";
    private static final String CHAVE_SEQUENCIAL = "ia.distribuicao.sequencial";

    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper json;
    @Autowired private AgendadorDaFilaAguardandoHumano agendador;
    @Autowired private LeituraDaFilaAguardandoHumano fila;
    @Autowired private VinculoDoLeadRepositorio vinculos;
    @Autowired private AtendenteDisponivelRepositorio rodizio;

    @Autowired
    @Qualifier(Pools.CHAT_TRANSACTION_MANAGER) private PlatformTransactionManager chatTransacoes;

    @Autowired
    @Qualifier(Pools.CHAT_DATA_SOURCE) private DataSource chat;

    private final AtomicInteger sequencia = new AtomicInteger();
    private List<Map<String, Object>> usuariosAntes;
    private List<Map<String, Object>> disponibilidadeAntes;
    private List<Map<String, Object>> configuracaoAntes;
    private UUID gestor;

    @BeforeEach
    void preparar() {
        usuariosAntes = jdbc.queryForList("SELECT id, status_presenca::text AS presenca FROM usuario");
        disponibilidadeAntes = jdbc.queryForList(
                "SELECT atendente_id, disponivel_para_ia, atualizado_em FROM disponibilidade_atendente_ia");
        configuracaoAntes = jdbc.queryForList(
                "SELECT chave, valor FROM configuracao_automacao WHERE chave LIKE 'ia.distribuicao.%'"
                        + " OR chave LIKE 'alerta.horario_cliente.%'");
        gestor = jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, ApoioAutenticacao.EMAIL_GESTOR);
        jdbc.update("UPDATE usuario SET status_presenca = 'OFFLINE'");
        jdbc.update("UPDATE disponibilidade_atendente_ia SET disponivel_para_ia = FALSE");
        ligar(CHAVE_VINCULADO, false);
        ligarFila(false);
        // A chave antiga nao e mais lida: com ela desligada as ferias continuam valendo em todos os testes.
        ligar(CHAVE, false);
    }

    @AfterEach
    void restaurar() {
        ligarFila(false);
        configuracaoAntes.forEach(linha -> jdbc.update(
                "UPDATE configuracao_automacao SET valor = ? WHERE chave = ?", linha.get("valor"), linha.get("chave")));
        jdbc.update("DELETE FROM substituto_em_ferias");
        jdbc.update("DELETE FROM substituto_em_ferias_historico");
        jdbc.update("DELETE FROM ferias_usuario");
        jdbc.update("DELETE FROM fila_aguardando_humano");
        String leads = "(SELECT id FROM lead WHERE nome LIKE '" + PREFIXO + "%')";
        jdbc.update("DELETE FROM lead_atendente_vinculado WHERE lead_id IN " + leads);
        jdbc.update("DELETE FROM comando_automacao_idempotencia WHERE atendimento_id IN"
                + " (SELECT id FROM atendimento WHERE lead_id IN " + leads + ")");
        jdbc.update("DELETE FROM outbox_evento WHERE payload->>'leadId' IN (SELECT id::text FROM lead WHERE nome LIKE ?)",
                PREFIXO + "%");
        jdbc.update("DELETE FROM audit_log WHERE lead_id IN " + leads);
        jdbc.update("DELETE FROM evento_timeline WHERE lead_id IN " + leads);
        jdbc.update("DELETE FROM mensagem WHERE atendimento_id IN (SELECT id FROM atendimento WHERE lead_id IN " + leads + ")");
        jdbc.update("DELETE FROM atendimento WHERE lead_id IN " + leads);
        jdbc.update("DELETE FROM lead WHERE nome LIKE ?", PREFIXO + "%");
        jdbc.update("DELETE FROM disponibilidade_atendente_ia");
        for (Map<String, Object> linha : disponibilidadeAntes) {
            jdbc.update("INSERT INTO disponibilidade_atendente_ia(atendente_id, disponivel_para_ia, atualizado_em)"
                    + " VALUES (?,?,?)", linha.get("atendente_id"), linha.get("disponivel_para_ia"), linha.get("atualizado_em"));
        }
        for (Map<String, Object> linha : usuariosAntes) {
            jdbc.update("UPDATE usuario SET status_presenca = CAST(? AS status_presenca) WHERE id = ?",
                    linha.get("presenca"), linha.get("id"));
        }
        jdbc.update("DELETE FROM usuario_setor WHERE usuario_id IN (SELECT id FROM usuario WHERE nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM setor WHERE nome LIKE ?", PREFIXO + "%");
        jdbc.update("DELETE FROM usuario WHERE nome LIKE ?", PREFIXO + "%");
    }

    // --- a chave antiga nao desliga mais as ferias ---------------------------------------------------------------

    @Test
    @DisplayName("chave antiga false: as ferias valem do mesmo jeito e a resposta mantem os mesmos campos")
    void chaveAntigaDesligadaNaoDesligaAsFerias() throws Exception {
        ligar(CHAVE, false);
        UUID r1 = atendente("R1", "ONLINE", true);
        UUID r2 = atendente("R2", "ONLINE", true);
        UUID cirurgia = atendente("CIR", "ONLINE", false);
        deFerias(r1);
        deFerias(cirurgia);
        substituto(cirurgia, null);

        JsonNode rodado = ok(proximoHumano(atendimentoNaIa("off-rodizio"), "off-1"));
        JsonNode direto = ok(transferir(atendimentoNaIa("off-direto"), cirurgia, "off-2"));

        assertThat(rodado.path("atendenteId").asText()).isEqualTo(r2.toString());
        assertThat(direto.path("atendenteId").asText()).isEqualTo(r2.toString());
        assertThat(direto.path("redirecionadoPorFerias").asBoolean()).isTrue();
        assertThat(rodado.fieldNames()).toIterable().containsExactly(
                "atendimentoId", "atendenteId", "status",
                "dentroDoExpediente", "redirecionadoPorFerias", "destinoEmFerias");
        assertThat(rodado.path("destinoEmFerias").asBoolean()).isFalse();
    }

    // --- linhas do diagrama --------------------------------------------------------------------------------------

    @Test
    @DisplayName("cirurgia trabalhando, online ou offline: direto para ela, sem redirecionar")
    void cirurgiaTrabalhandoRecebeDireto() throws Exception {
        atendente("R1", "ONLINE", true);
        for (String presenca : List.of("ONLINE", "OFFLINE")) {
            UUID cirurgia = atendente("CIR-" + presenca, presenca, false);
            substituto(cirurgia, null);

            JsonNode resposta = ok(transferir(atendimentoNaIa("cir-" + presenca), cirurgia, "cir-" + presenca));

            assertThat(resposta.path("atendenteId").asText()).isEqualTo(cirurgia.toString());
            assertThat(resposta.path("redirecionadoPorFerias").asBoolean()).isFalse();
            assertThat(resposta.has("destinoOriginalId")).isFalse();
        }
    }

    @Test
    @DisplayName("cirurgia de ferias: a transferencia direta vai para o rodizio, avisando")
    void cirurgiaDeFeriasVaiParaORodizio() throws Exception {
        UUID r1 = atendente("R1", "ONLINE", true);
        UUID cirurgia = atendente("CIR", "ONLINE", false);
        deFerias(cirurgia);
        substituto(cirurgia, null);

        JsonNode resposta = ok(transferir(atendimentoNaIa("cir-ferias"), cirurgia, "cir-ferias"));

        assertThat(resposta.path("atendenteId").asText()).isEqualTo(r1.toString());
        assertThat(resposta.path("redirecionadoPorFerias").asBoolean()).isTrue();
        assertThat(resposta.path("destinoOriginalId").asText()).isEqualTo(cirurgia.toString());
        assertThat(resposta.path("destinoEmFerias").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("cirurgia de ferias e rodizio vazio: 409 SEM_ATENDENTE_ONLINE, e o aguardar-atendente enfileira")
    void cirurgiaDeFeriasSemNinguemOnline() throws Exception {
        atendente("R1", "OFFLINE", true);
        UUID cirurgia = atendente("CIR", "ONLINE", false);
        deFerias(cirurgia);
        substituto(cirurgia, null);
        UUID atendimento = atendimentoNaIa("cir-vazio");

        ResponseEntity<String> recusa = transferir(atendimento, cirurgia, "cir-vazio");

        assertThat(recusa.getStatusCode()).as(recusa.getBody()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(json.readTree(recusa.getBody()).path("motivo").asText()).isEqualTo("SEM_ATENDENTE_ONLINE");
        assertThat(dono(atendimento)).isNull();
        ligarFila(true);
        assertThat(interno(atendimento, "/aguardar-atendente", "cir-vazio-fila", null).getStatusCode())
                .isEqualTo(HttpStatus.ACCEPTED);
    }

    @Test
    @DisplayName("um do rodizio de ferias: o substituto entra e recebe, e o outro segue recebendo")
    void substitutoEntraNoLugarDeQuemEstaDeFerias() throws Exception {
        UUID r1 = atendente("R1", "ONLINE", true);
        UUID r2 = atendente("R2", "ONLINE", true);
        UUID cirurgia = atendente("CIR", "ONLINE", false);
        deFerias(r1);
        substituto(r1, cirurgia);

        List<String> donos = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            donos.add(ok(proximoHumano(atendimentoNaIa("um-" + i), "um-" + i)).path("atendenteId").asText());
        }

        assertThat(donos).containsExactlyInAnyOrder(r2.toString(), cirurgia.toString());
    }

    @Test
    @DisplayName("os dois do rodizio de ferias: so o substituto, uma unica vez")
    void osDoisDeFeriasSoOSubstituto() throws Exception {
        UUID r1 = atendente("R1", "ONLINE", true);
        UUID r2 = atendente("R2", "ONLINE", true);
        UUID cirurgia = atendente("CIR", "ONLINE", false);
        deFerias(r1);
        deFerias(r2);
        substituto(r1, cirurgia);
        substituto(r2, cirurgia);

        assertThat(candidatos(EscopoDoRodizio.GLOBAL)).containsExactly(cirurgia);
        assertThat(ok(proximoHumano(atendimentoNaIa("dois"), "dois")).path("atendenteId").asText())
                .isEqualTo(cirurgia.toString());
    }

    @Test
    @DisplayName("substituto tambem de ferias nao entra: tudo vai para quem sobrou")
    void substitutoDeFeriasNaoEntra() throws Exception {
        UUID r1 = atendente("R1", "ONLINE", true);
        UUID r2 = atendente("R2", "ONLINE", true);
        UUID cirurgia = atendente("CIR", "ONLINE", false);
        deFerias(r1);
        deFerias(cirurgia);
        substituto(r1, cirurgia);
        substituto(cirurgia, null);

        assertThat(candidatos(EscopoDoRodizio.GLOBAL)).containsExactly(r2);
        JsonNode direto = ok(transferir(atendimentoNaIa("sobrou"), cirurgia, "sobrou"));
        assertThat(direto.path("atendenteId").asText()).isEqualTo(r2.toString());
        assertThat(direto.path("redirecionadoPorFerias").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("substituto offline nao recebe: ONLINE continua exigido, e o motivo continua SEM_ATENDENTE_ONLINE")
    void substitutoOfflineNaoRecebe() throws Exception {
        UUID r1 = atendente("R1", "ONLINE", true);
        UUID cirurgia = atendente("CIR", "OFFLINE", false);
        deFerias(r1);
        substituto(r1, cirurgia);

        ResponseEntity<String> recusa = proximoHumano(atendimentoNaIa("offline"), "offline");

        assertThat(recusa.getStatusCode()).as(recusa.getBody()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(json.readTree(recusa.getBody()).path("motivo").asText()).isEqualTo("SEM_ATENDENTE_ONLINE");
    }

    @Test
    @DisplayName("destino direto com substituto usuario: vai para ele; se ele esta de ferias, segue como rodizio")
    void destinoComSubstitutoUsuario() throws Exception {
        UUID r1 = atendente("R1", "ONLINE", true);
        UUID r2 = atendente("R2", "OFFLINE", true);
        UUID cirurgia = atendente("CIR", "ONLINE", false);
        deFerias(r2);
        substituto(r2, cirurgia);

        JsonNode paraSubstituto = ok(transferir(atendimentoNaIa("sub-1"), r2, "sub-1"));
        deFerias(cirurgia);
        JsonNode paraRodizio = ok(transferir(atendimentoNaIa("sub-2"), r2, "sub-2"));

        assertThat(paraSubstituto.path("atendenteId").asText()).isEqualTo(cirurgia.toString());
        assertThat(paraSubstituto.path("destinoOriginalId").asText()).isEqualTo(r2.toString());
        assertThat(paraRodizio.path("atendenteId").asText()).isEqualTo(r1.toString());
        assertThat(paraRodizio.path("redirecionadoPorFerias").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("de ferias sem substituto configurado: vai para o rodizio, nunca para quem esta de ferias")
    void semSubstitutoVaiParaORodizio() throws Exception {
        UUID r1 = atendente("R1", "ONLINE", true);
        UUID cirurgia = atendente("CIR", "ONLINE", false);
        deFerias(cirurgia);

        JsonNode resposta = ok(transferir(atendimentoNaIa("sem-sub"), cirurgia, "sem-sub"));

        assertThat(resposta.path("atendenteId").asText()).isEqualTo(r1.toString());
        assertThat(resposta.path("destinoEmFerias").asBoolean()).isFalse();
        assertThat(resposta.path("redirecionadoPorFerias").asBoolean()).isTrue();
        assertThat(resposta.path("destinoOriginalId").asText()).isEqualTo(cirurgia.toString());
    }

    @Test
    @DisplayName("de ferias sem substituto e rodizio vazio: 409 SEM_ATENDENTE_ONLINE, o atendimento fica sem dono")
    void semSubstitutoERodizioVazioRecusa() throws Exception {
        atendente("R1", "OFFLINE", true);
        UUID cirurgia = atendente("CIR", "ONLINE", false);
        deFerias(cirurgia);
        UUID atendimento = atendimentoNaIa("sem-sub-vazio");

        ResponseEntity<String> recusa = transferir(atendimento, cirurgia, "sem-sub-vazio");

        assertThat(recusa.getStatusCode()).as(recusa.getBody()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(json.readTree(recusa.getBody()).path("motivo").asText()).isEqualTo("SEM_ATENDENTE_ONLINE");
        assertThat(dono(atendimento)).isNull();
    }

    @Test
    @DisplayName("pedido sobre conversa ja humana tambem e redirecionado, sem virar erro de estado")
    void conversaHumanaRedirecionada() throws Exception {
        UUID r1 = atendente("R1", "ONLINE", true);
        UUID cirurgia = atendente("CIR", "ONLINE", false);
        UUID atendimento = atendimentoNaIa("humana");
        ok(proximoHumano(atendimento, "humana-1"));
        deFerias(cirurgia);
        substituto(cirurgia, null);

        JsonNode resposta = ok(transferir(atendimento, cirurgia, "humana-2"));

        assertThat(resposta.path("atendenteId").asText()).isEqualTo(r1.toString());
        assertThat(resposta.path("redirecionadoPorFerias").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("vinculado de ferias e ignorado e segue o rodizio")
    void vinculadoDeFeriasIgnorado() throws Exception {
        ligar(CHAVE_VINCULADO, true);
        Awaitility.await().atMost(Duration.ofSeconds(10)).until(vinculos::habilitado);
        UUID r1 = atendente("R1", "ONLINE", true);
        UUID r2 = atendente("R2", "ONLINE", true);
        deFerias(r1);
        UUID atendimento = atendimentoNaIa("vinculado");
        jdbc.update("INSERT INTO lead_atendente_vinculado (lead_id, atendente_id, origem)"
                + " SELECT lead_id, ?, 'TRANSFERENCIA' FROM atendimento WHERE id = ?", r1, atendimento);

        JsonNode resposta = ok(proximoHumano(atendimento, "vinculado"));

        assertThat(resposta.path("atendenteId").asText()).isEqualTo(r2.toString());
    }

    @Test
    @DisplayName("fila do aguardar-atendente: a nova tentativa respeita ferias e substituto")
    void novaTentativaDaFilaRespeitaFeriasESubstituto() {
        ligarFila(true);
        UUID r1 = atendente("R1", "OFFLINE", true);
        UUID cirurgia = atendente("CIR", "OFFLINE", false);
        deFerias(r1);
        substituto(r1, cirurgia);
        UUID atendimento = atendimentoNaIa("fila");
        assertThat(interno(atendimento, "/aguardar-atendente", "fila-1", null).getStatusCode())
                .isEqualTo(HttpStatus.ACCEPTED);

        presenca(r1, "ONLINE");
        agendador.distribuirPendentes();
        assertThat(dono(atendimento)).isNull();

        presenca(cirurgia, "ONLINE");
        agendador.distribuirPendentes();
        assertThat(dono(atendimento)).isEqualTo(cirurgia);
    }

    // --- periodos ------------------------------------------------------------------------------------------------

    @Test
    @DisplayName("periodo futuro ou passado nao tem efeito; o inicio entra e o fim ja esta fora")
    void bordasDoPeriodo() {
        UUID r1 = atendente("R1", "ONLINE", true);
        ferias(r1, "1 hour", "2 hours");
        ferias(r1, "-2 hours", "-1 hour");
        assertThat(candidatos(EscopoDoRodizio.GLOBAL)).containsExactly(r1);

        // CURRENT_TIMESTAMP e o instante da transacao: da para pousar exatamente nas bordas.
        UUID borda = atendente("BORDA", "ONLINE", true);
        JdbcTemplate naTransacao = new JdbcTemplate(chat);
        List<Boolean> efeitos = noChat(() -> {
            naTransacao.update("INSERT INTO ferias_usuario (usuario_id, inicio, fim, criado_por)"
                    + " VALUES (?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP + INTERVAL '1 hour', ?)", borda, gestor);
            boolean entraNoInicio = !ids(rodizio.listarDisponiveisParaIa()).contains(borda);
            naTransacao.update("UPDATE ferias_usuario SET inicio = CURRENT_TIMESTAMP - INTERVAL '1 hour',"
                    + " fim = CURRENT_TIMESTAMP WHERE usuario_id = ?", borda);
            boolean saiNoFim = ids(rodizio.listarDisponiveisParaIa()).contains(borda);
            return List.of(entraNoInicio, saiNoFim);
        });

        assertThat(efeitos).containsExactly(true, true);
    }

    @Test
    @DisplayName("gestor agenda, a sobreposicao e recusada e o cancelamento libera o periodo sem apagar o historico")
    void agendaECancelaPelaApi() throws Exception {
        UUID r1 = atendente("R1", "ONLINE", true);
        LocalDate hoje = LocalDate.now(ZoneId.of("America/Sao_Paulo"));
        String url = "/api/v1/usuarios/" + r1 + "/ferias";

        ResponseEntity<String> criado = gestao(HttpMethod.POST, url,
                Map.of("dataInicio", hoje.toString(), "dataFim", hoje.plusDays(5).toString()));
        ResponseEntity<String> sobreposto = gestao(HttpMethod.POST, url,
                Map.of("dataInicio", hoje.plusDays(5).toString(), "dataFim", hoje.plusDays(9).toString()));
        ResponseEntity<String> invertido = gestao(HttpMethod.POST, url,
                Map.of("dataInicio", hoje.plusDays(9).toString(), "dataFim", hoje.plusDays(8).toString()));

        assertThat(criado.getStatusCode()).as(criado.getBody()).isEqualTo(HttpStatus.CREATED);
        assertThat(sobreposto.getStatusCode()).as(sobreposto.getBody()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(json.readTree(sobreposto.getBody()).path("motivo").asText()).isEqualTo("SOBREPOSICAO");
        assertThat(invertido.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        JsonNode periodo = json.readTree(criado.getBody()).path("periodos").get(0);
        assertThat(periodo.path("situacao").asText()).isEqualTo("ATUAL");
        assertThat(periodo.path("dataFim").asText()).isEqualTo(hoje.plusDays(5).toString());
        assertThat(gestao(HttpMethod.GET, "/api/v1/ferias/vigentes", null).getBody())
                .contains(r1.toString()).contains(hoje.plusDays(5).toString());
        assertThat(candidatos(EscopoDoRodizio.GLOBAL)).isEmpty();

        ResponseEntity<String> cancelado = gestao(HttpMethod.DELETE, url + "/" + periodo.path("id").asText(), null);

        assertThat(cancelado.getStatusCode()).as(cancelado.getBody()).isEqualTo(HttpStatus.OK);
        assertThat(json.readTree(cancelado.getBody()).path("periodos")).isEmpty();
        assertThat(candidatos(EscopoDoRodizio.GLOBAL)).containsExactly(r1);
        assertThat(jdbc.queryForObject(
                "SELECT count(*) FROM ferias_usuario WHERE usuario_id = ? AND cancelado_por = ?",
                Integer.class, r1, gestor)).isEqualTo(1);
    }

    @Test
    @DisplayName("atendente e subgestor nao agendam nem veem a ficha; a chave antiga desligada nao impede o gestor")
    void permissoes() throws Exception {
        UUID r1 = atendente("R1", "OFFLINE", true);
        String url = "/api/v1/usuarios/" + r1 + "/ferias";
        Map<String, String> periodo = Map.of("dataInicio", "2999-01-01", "dataFim", "2999-01-02");

        assertThat(como(ApoioAutenticacao.EMAIL_ANA, ApoioAutenticacao.SENHA_ATENDENTE, HttpMethod.POST, url, periodo)
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(como(ApoioAutenticacao.EMAIL_SUBGESTOR, ApoioAutenticacao.SENHA_SUBGESTOR,
                HttpMethod.POST, url, periodo).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(como(ApoioAutenticacao.EMAIL_SUBGESTOR, ApoioAutenticacao.SENHA_SUBGESTOR, HttpMethod.GET, url, null)
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(gestao(HttpMethod.POST, url, periodo).getStatusCode()).isEqualTo(HttpStatus.CREATED);

        ligar(CHAVE, false);
        ResponseEntity<String> semChave = gestao(HttpMethod.POST, url,
                Map.of("dataInicio", "2999-02-01", "dataFim", "2999-02-02"));
        assertThat(semChave.getStatusCode()).as(semChave.getBody()).isEqualTo(HttpStatus.CREATED);
        assertThat(json.readTree(semChave.getBody()).path("habilitada").asBoolean()).isTrue();
    }

    // --- setor e estrategia: as variantes do SQL contra o banco --------------------------------------------------

    @Test
    @DisplayName("setor pedido: o substituto entra pelo setor de quem esta de ferias, nas duas estrategias")
    void substitutoHerdaOSetorDoMembro() {
        UUID setor = UUID.randomUUID();
        UUID outro = UUID.randomUUID();
        jdbc.update("INSERT INTO setor (id, nome) VALUES (?, ?)", setor, PREFIXO + "setor");
        jdbc.update("INSERT INTO setor (id, nome) VALUES (?, ?)", outro, PREFIXO + "outro");
        UUID r1 = atendente("R1", "ONLINE", true);
        UUID cirurgia = atendente("CIR", "ONLINE", false);
        jdbc.update("INSERT INTO usuario_setor (usuario_id, setor_id) VALUES (?, ?)", r1, setor);
        deFerias(r1);
        substituto(r1, cirurgia);

        for (boolean sequencial : new boolean[] {false, true}) {
            ligar(CHAVE_SEQUENCIAL, sequencial);
            assertThat(candidatos(new EscopoDoRodizio(setor, true))).containsExactly(cirurgia);
            assertThat(candidatos(new EscopoDoRodizio(outro, true))).isEmpty();
            assertThat(candidatos(new EscopoDoRodizio(null, true))).containsExactly(cirurgia);
        }
        var funil = noChat(() -> rodizio.diagnosticar(new EscopoDoRodizio(setor, true)));
        assertThat(funil.disponiveisParaIa()).isEqualTo(2);
        assertThat(funil.online()).isEqualTo(1);
        assertThat(noChat(() -> rodizio.disponivelPorId(cirurgia, false))).isPresent();
        assertThat(noChat(() -> rodizio.disponivelPorId(r1, false))).isEmpty();
    }

    // --- expediente ----------------------------------------------------------------------------------------------

    @Test
    @DisplayName("dentroDoExpediente segue o horario da instancia: dia fechado, janela propria e janela padrao")
    void dentroDoExpedienteSegueAConfiguracao() throws Exception {
        atendente("R1", "ONLINE", true);
        try {
            janelaDeTodosOsDias("fechado");
            assertThat(dentroDoExpediente("fechado")).isFalse();

            janelaDeTodosOsDias("00:00-23:59");
            assertThat(dentroDoExpediente("propria")).isEqualTo(agoraDentroDe("00:00", "23:59"));

            janelaDeTodosOsDias("padrao");
            assertThat(dentroDoExpediente("padrao")).isEqualTo(agoraDentroDe(
                    valor("alerta.horario_cliente.inicio"), valor("alerta.horario_cliente.fim")));
        } finally {
            janelaDeTodosOsDias("padrao");
        }
    }

    // --- apoio ---------------------------------------------------------------------------------------------------

    private boolean dentroDoExpediente(String marcador) throws Exception {
        return ok(proximoHumano(atendimentoNaIa(marcador), marcador)).path("dentroDoExpediente").asBoolean();
    }

    private static boolean agoraDentroDe(String inicio, String fim) {
        LocalTime agora = LocalTime.now(ZoneId.of("America/Sao_Paulo"));
        return !agora.isBefore(LocalTime.parse(inicio)) && agora.isBefore(LocalTime.parse(fim));
    }

    private String valor(String chave) {
        return jdbc.queryForObject("SELECT valor FROM configuracao_automacao WHERE chave = ?", String.class, chave);
    }

    /** Pela API, como a tela grava: o expediente e lido com cache, que um UPDATE direto nao invalida. */
    private void janelaDeTodosOsDias(String valor) {
        for (String dia : List.of("seg", "ter", "qua", "qui", "sex", "sab", "dom")) {
            ResponseEntity<String> resposta = gestao(
                    HttpMethod.PUT, "/api/v1/automacao/config/alerta.horario_cliente." + dia, Map.of("valor", valor));
            assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        }
    }

    private <T> T noChat(Supplier<T> chamada) {
        return ContextoDeServico.buscarComo(
                "teste-ferias", () -> new TransactionTemplate(chatTransacoes).execute(status -> chamada.get()));
    }

    private List<UUID> candidatos(EscopoDoRodizio escopo) {
        return noChat(() -> ids(rodizio.listarDisponiveisParaIa(escopo)));
    }

    private static List<UUID> ids(List<AtendenteDisponivelParaIa> candidatos) {
        return candidatos.stream().map(AtendenteDisponivelParaIa::usuarioId).toList();
    }

    private UUID atendente(String marcador, String presenca, boolean disponivelParaIa) {
        UUID id = UUID.randomUUID();
        String senha = jdbc.queryForObject("SELECT senha_hash FROM usuario WHERE papel = 'GESTOR' LIMIT 1", String.class);
        jdbc.update("INSERT INTO usuario (id,nome,email,senha_hash,papel,status_presenca,ativo)"
                        + " VALUES (?,?,?,?,'ATENDENTE',CAST(? AS status_presenca),TRUE)",
                id, PREFIXO + marcador, id + "@e242.invalid", senha, presenca);
        jdbc.update("INSERT INTO disponibilidade_atendente_ia (atendente_id,disponivel_para_ia) VALUES (?,?)",
                id, disponivelParaIa);
        return id;
    }

    private void presenca(UUID usuario, String presenca) {
        jdbc.update("UPDATE usuario SET status_presenca = CAST(? AS status_presenca) WHERE id = ?", presenca, usuario);
    }

    private void deFerias(UUID usuario) {
        ferias(usuario, "-1 hour", "1 day");
    }

    private void ferias(UUID usuario, String inicio, String fim) {
        jdbc.update("INSERT INTO ferias_usuario (usuario_id, inicio, fim, criado_por)"
                + " VALUES (?, now() + CAST(? AS interval), now() + CAST(? AS interval), ?)", usuario, inicio, fim, gestor);
    }

    /** {@code substituto} nulo = rodizio geral. */
    private void substituto(UUID usuario, UUID substituto) {
        jdbc.update("INSERT INTO substituto_em_ferias (usuario_id, destino, substituto_id, atualizado_por)"
                + " VALUES (?,?,?,?)", usuario, substituto == null ? "RODIZIO" : "USUARIO", substituto, gestor);
    }

    private UUID atendimentoNaIa(String marcador) {
        UUID lead = UUID.randomUUID();
        jdbc.update("INSERT INTO lead (id,nome,telefone,status_basico,ultima_interacao_em,ultima_mensagem_do_lead_em)"
                        + " VALUES (?,?,?,'IA'::status_basico_lead,now(),now())",
                lead, PREFIXO + marcador, "55619242" + String.format("%05d", sequencia.incrementAndGet()));
        UUID atendimento = UUID.randomUUID();
        jdbc.update("INSERT INTO atendimento (id,lead_id,status,iniciado_em) VALUES (?,?,'EM_IA'::status_atendimento,now())",
                atendimento, lead);
        return atendimento;
    }

    private UUID dono(UUID atendimento) {
        return jdbc.queryForObject("SELECT atendente_id FROM atendimento WHERE id = ?", UUID.class, atendimento);
    }

    private void ligar(String chave, boolean valor) {
        jdbc.update("UPDATE configuracao_automacao SET valor = ? WHERE chave = ?", Boolean.toString(valor), chave);
    }

    private void ligarFila(boolean ligada) {
        ligar(CHAVE_FILA, ligada);
        Awaitility.await().atMost(Duration.ofSeconds(10)).until(() -> fila.habilitada() == ligada);
    }

    private JsonNode ok(ResponseEntity<String> resposta) throws Exception {
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        return json.readTree(resposta.getBody());
    }

    private ResponseEntity<String> transferir(UUID atendimento, UUID destino, String chave) {
        return interno(atendimento, "/transferir", chave, Map.of("atendenteId", destino));
    }

    private ResponseEntity<String> proximoHumano(UUID atendimento, String chave) {
        return interno(atendimento, "/transferir-proximo-humano", chave, null);
    }

    private ResponseEntity<String> interno(UUID atendimento, String caminho, String chave, Object corpo) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", TOKEN);
        cabecalhos.set("Idempotency-Key", "e242-" + atendimento + chave);
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange("/internal/v1/atendimentos/" + atendimento + caminho, HttpMethod.POST,
                new HttpEntity<>(corpo, cabecalhos), String.class);
    }

    private ResponseEntity<String> gestao(HttpMethod metodo, String url, Object corpo) {
        return como(ApoioAutenticacao.EMAIL_GESTOR, ApoioAutenticacao.SENHA_GESTOR, metodo, url, corpo);
    }

    private ResponseEntity<String> como(String email, String senha, HttpMethod metodo, String url, Object corpo) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(ApoioAutenticacao.login(http, email, senha).accessToken());
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(url, metodo, new HttpEntity<>(corpo, cabecalhos), String.class);
    }
}
