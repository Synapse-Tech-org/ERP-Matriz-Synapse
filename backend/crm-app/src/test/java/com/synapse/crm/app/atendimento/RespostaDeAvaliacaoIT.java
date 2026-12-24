package com.synapse.crm.app.atendimento;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.canal.CanalFake;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;
import com.synapse.crm.app.seguranca.ApoioRls;
import com.synapse.crm.atendimento.application.painel.CartaoAtendimento;
import com.synapse.crm.atendimento.application.painel.ListarAtendimentosVisiveisUseCase;
import com.synapse.crm.atendimento.application.painel.VisaoAtendimento;
import com.synapse.crm.atendimento.application.respostaavaliacao.ConviteDeAvaliacaoRepositorio;
import com.synapse.crm.atendimento.infrastructure.webhook.ProcessadorDeWebhookEntrada;
import com.synapse.crm.sharedkernel.identidade.PapelUsuario;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * E245: o toque do cliente no botao do convite de avaliacao fica no atendimento finalizado.
 *
 * <p>Entra pelas duas portas reais — {@code /webhook/canal} mais o processador agendado, e
 * {@code POST /internal/v1/atendimentos/{id}/mensagens-enviadas} para o convite.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@Import(RespostaDeAvaliacaoIT.Config.class)
@TestPropertySource(
        properties = {
            "synapse.canal.whatsapp.provedor=fake",
            "synapse.canal.outbox.intervalo-ms=3600000",
            "synapse.canal.webhook.intervalo-ms=3600000",
            "synapse.seguranca.token-interno=token-resposta-avaliacao"
        })
class RespostaDeAvaliacaoIT extends PostgresIT {

    private static final String PREFIXO = "E245-";
    private static final String TOKEN = "token-resposta-avaliacao";
    private static final String CHAVE = "atendimento.resposta_avaliacao_no_finalizado";
    private static final String OPCOES_DOS_BOTOES =
            "[{\"id\":\"avaliacao:ruim\",\"titulo\":\"Ruim\"},{\"id\":\"avaliacao:bom\",\"titulo\":\"Bom\"},"
                    + "{\"id\":\"avaliacao:otimo\",\"titulo\":\"Otimo\"}]";

    @TestConfiguration
    static class Config {
        @Bean
        @Primary
        RelogioAdiantavel relogioE245() {
            return new RelogioAdiantavel();
        }
    }

    /** Anda junto com o relogio real (o cache da chave expira) e pode ser adiantado. */
    static class RelogioAdiantavel extends Clock {
        private final AtomicReference<Duration> avanco = new AtomicReference<>(Duration.ZERO);

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zona) {
            return this;
        }

        @Override
        public Instant instant() {
            return Instant.now().plus(avanco.get());
        }

        void avancar(Duration duracao) {
            avanco.updateAndGet(atual -> atual.plus(duracao));
        }

        void zerar() {
            avanco.set(Duration.ZERO);
        }
    }

    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper json;
    @Autowired private ProcessadorDeWebhookEntrada processador;
    @Autowired private ListarAtendimentosVisiveisUseCase listarPainel;
    @Autowired private RelogioAdiantavel relogio;
    @Autowired @Qualifier(Pools.CHAT_TRANSACTION_MANAGER) private PlatformTransactionManager gerenteDoChat;
    @MockitoSpyBean private ConviteDeAvaliacaoRepositorio convites;

    private UUID ana;
    private final List<UUID> leads = new ArrayList<>();

    @BeforeEach
    void preparar() {
        relogio.zerar();
        ana = jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, ApoioAutenticacao.EMAIL_ANA);
        ligar(true);
    }

    @AfterEach
    void limpar() {
        ApoioRls.sair();
        relogio.zerar();
        ligar(false);
        jdbc.update("DELETE FROM webhook_entrada WHERE payload LIKE ?", "%\"id\":\"" + PREFIXO + "%");
        jdbc.update("DELETE FROM mensagem_recebida_idempotencia WHERE wamid LIKE ?", PREFIXO + "%");
        leads.forEach(this::apagarLead);
        leads.clear();
    }

    @ParameterizedTest
    @ValueSource(strings = {OPCOES_DOS_BOTOES, "[\"Ruim\",\"Bom\",\"Otimo\"]"})
    @DisplayName("1. caso real: o toque em Otimo fica no atendimento finalizado")
    void respostaAoConvite_ficaNoFinalizado(String opcoes) throws Exception {
        Cenario cenario = finalizarEConvidar("AVALIACAO", opcoes);
        String statusAntes = statusDoLead(cenario.lead());

        String entrada = receber(cenario.telefone(), "Otimo", cenario.wamidDoConvite());

        assertThat(atendimentosDo(cenario.lead())).containsExactly(cenario.atendimento());
        assertThat(atendimentoDaMensagem(entrada)).isEqualTo(cenario.atendimento());
        assertThat(statusDoLead(cenario.lead())).isEqualTo(statusAntes);
        assertThat(jdbc.queryForObject(
                        "SELECT atendente_responsavel_id FROM lead WHERE id = ?", UUID.class, cenario.lead()))
                .isNull();
        assertThat(jdbc.queryForObject(
                        "SELECT status::text FROM atendimento WHERE id = ?", String.class, cenario.atendimento()))
                .isEqualTo("FINALIZADO");
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM mensagem_referencia r JOIN mensagem_id_externo x"
                                + " ON x.mensagem_id = r.mensagem_id WHERE x.wamid = ?",
                        Integer.class,
                        entrada))
                .isEqualTo(1);
        assertThat(jdbc.queryForObject(
                        "SELECT l.ultima_mensagem_do_lead_em >= a.finalizado_em FROM lead l"
                                + " JOIN atendimento a ON a.lead_id = l.id WHERE a.id = ?",
                        Boolean.class,
                        cenario.atendimento()))
                .isTrue();
        assertThat(eventosDo(cenario.atendimento()))
                .contains("MENSAGEM_RECEBIDA")
                .doesNotContain("ATENDIMENTO_INICIADO");

        JsonNode resolvido = atendimentoDaEntrada(entrada);
        assertThat(resolvido.path("atendimentoId").asText()).isEqualTo(cenario.atendimento().toString());
        assertThat(resolvido.path("status").asText()).isEqualTo("FINALIZADO");
        assertThat(resolvido.path("ativo").asBoolean()).isFalse();
        assertThat(resolvido.path("respostaDeAvaliacao").asBoolean()).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"ótimo", " OTIMO ", "Ótimo"})
    @DisplayName("2. acento, caixa e espacos nao mudam a opcao")
    void respostaNormalizada_ficaNoFinalizado(String resposta) throws Exception {
        Cenario cenario = finalizarEConvidar("AVALIACAO", OPCOES_DOS_BOTOES);

        String entrada = receber(cenario.telefone(), resposta, cenario.wamidDoConvite());

        assertThat(atendimentosDo(cenario.lead())).containsExactly(cenario.atendimento());
        assertThat(atendimentoDaEntrada(entrada).path("respostaDeAvaliacao").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("3. texto livre citando o convite abre atendimento novo")
    void textoLivre_abreNovo() throws Exception {
        Cenario cenario = finalizarEConvidar("AVALIACAO", OPCOES_DOS_BOTOES);

        String entrada = receber(cenario.telefone(), "Otimo, mas quero remarcar", cenario.wamidDoConvite());

        assertAbriuNovo(cenario, entrada);
    }

    @Test
    @DisplayName("4. resposta sem citacao abre atendimento novo")
    void semCitacao_abreNovo() throws Exception {
        Cenario cenario = finalizarEConvidar("AVALIACAO", OPCOES_DOS_BOTOES);

        String entrada = receber(cenario.telefone(), "Otimo", null);

        assertAbriuNovo(cenario, entrada);
    }

    @Test
    @DisplayName("5. citacao de mensagem com outra origem abre atendimento novo")
    void outraOrigem_abreNovo() throws Exception {
        Cenario cenario = finalizarEConvidar("FOLLOW_UP", OPCOES_DOS_BOTOES);

        String entrada = receber(cenario.telefone(), "Otimo", cenario.wamidDoConvite());

        assertAbriuNovo(cenario, entrada);
    }

    @Test
    @DisplayName("5b. convite como a producao grava hoje (sem origem e sem opcoes) abre atendimento novo")
    void conviteSemOrigemNemOpcoes_abreNovo() throws Exception {
        Cenario cenario = finalizarEConvidar(null, null);

        String entrada = receber(cenario.telefone(), "Otimo", cenario.wamidDoConvite());

        assertAbriuNovo(cenario, entrada);
    }

    @Test
    @DisplayName("6. convite enviado ha mais de 3h, a mesma janela das automacoes, abre atendimento novo")
    void conviteAntigo_abreNovo() throws Exception {
        Cenario cenario = finalizarEConvidar("AVALIACAO", OPCOES_DOS_BOTOES);
        relogio.avancar(Duration.ofMinutes(181));

        String entrada = receber(cenario.telefone(), "Otimo", cenario.wamidDoConvite());

        assertAbriuNovo(cenario, entrada);
    }

    @Test
    @DisplayName("6b. o prazo vem da configuracao: com 24h, um toque depois de 4h ainda e avaliacao")
    void janelaConfigurada_valeNoLugarDoPadrao() throws Exception {
        Cenario cenario = finalizarEConvidar("AVALIACAO", OPCOES_DOS_BOTOES);
        definirJanela("1440");
        try {
            relogio.avancar(Duration.ofHours(4));

            String entrada = receber(cenario.telefone(), "Otimo", cenario.wamidDoConvite());

            assertThat(atendimentosDo(cenario.lead())).containsExactly(cenario.atendimento());
            assertThat(atendimentoDaEntrada(entrada).path("respostaDeAvaliacao").asBoolean()).isTrue();
        } finally {
            relogio.zerar();
            definirJanela("180");
        }
    }

    @Test
    @DisplayName("7. atendimento citado que nao e o mais recente do lead abre atendimento novo")
    void citadoNaoEOMaisRecente_abreNovo() throws Exception {
        Cenario cenario = finalizarEConvidar("AVALIACAO", OPCOES_DOS_BOTOES);
        receber(cenario.telefone(), "quero outro orcamento", null);
        UUID segundo = atendimentoAbertoDo(cenario.lead());
        finalizar(segundo);

        String entrada = receber(cenario.telefone(), "Otimo", cenario.wamidDoConvite());

        assertThat(atendimentosDo(cenario.lead())).hasSize(3);
        assertThat(atendimentoDaMensagem(entrada)).isNotIn(cenario.atendimento(), segundo);
        assertThat(atendimentoDaEntrada(entrada).path("respostaDeAvaliacao").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("8. com atendimento aberto a mensagem vai para ele e a regra nem e avaliada")
    void comAberto_vaiParaOAberto() throws Exception {
        Cenario cenario = finalizarEConvidar("AVALIACAO", OPCOES_DOS_BOTOES);
        receber(cenario.telefone(), "quero outro orcamento", null);
        UUID aberto = atendimentoAbertoDo(cenario.lead());
        clearInvocations(convites);

        String entrada = receber(cenario.telefone(), "Otimo", cenario.wamidDoConvite());

        assertThat(atendimentoDaMensagem(entrada)).isEqualTo(aberto);
        assertThat(atendimentosDo(cenario.lead())).hasSize(2);
        assertThat(atendimentoDaEntrada(entrada).path("respostaDeAvaliacao").asBoolean()).isFalse();
        verify(convites, never()).habilitada();
        verify(convites, never()).opcoesDoConvite(any(), any());
    }

    @ParameterizedTest
    @ValueSource(strings = {"Otimo", " OTIMO ", "Otimo, mas quero remarcar"})
    @DisplayName("9. chave desligada: abre atendimento novo como hoje, sem ler o convite")
    void chaveDesligada_comportamentoAtual(String resposta) throws Exception {
        Cenario cenario = finalizarEConvidar("AVALIACAO", OPCOES_DOS_BOTOES);
        ligar(false);
        clearInvocations(convites);

        String entrada = receber(cenario.telefone(), resposta, cenario.wamidDoConvite());

        assertAbriuNovo(cenario, entrada);
        assertThat(statusDoLead(cenario.lead())).isEqualTo("IA");
        verify(convites, never()).opcoesDoConvite(any(), any());
    }

    @Test
    @DisplayName("10. a nota continua sendo registrada no atendimento finalizado")
    void notaNoFinalizado_depoisDaResposta() {
        Cenario cenario = finalizarEConvidar("AVALIACAO", OPCOES_DOS_BOTOES);
        receber(cenario.telefone(), "Otimo", cenario.wamidDoConvite());

        ResponseEntity<String> nota = postarInterno(
                "/internal/v1/atendimentos/" + cenario.atendimento() + "/avaliacao",
                Map.of("nota", 10, "comentario", "Otimo"));

        assertThat(nota.getStatusCode().is2xxSuccessful()).as(nota.getBody()).isTrue();
        assertThat(jdbc.queryForObject(
                        "SELECT nota FROM avaliacao WHERE atendimento_id = ?", Integer.class, cenario.atendimento()))
                .isEqualTo(10);
    }

    @Test
    @DisplayName("11. assunto novo depois da avaliacao abre atendimento, sem contar a avaliacao como nao lida")
    void assuntoNovoDepois_abreNormalmente() throws Exception {
        Cenario cenario = finalizarEConvidar("AVALIACAO", OPCOES_DOS_BOTOES);
        receber(cenario.telefone(), "Otimo", cenario.wamidDoConvite());

        String entrada = receber(cenario.telefone(), "quero outro orcamento", null);

        assertAbriuNovo(cenario, entrada);
        assertThat(cartaoDoLead(cenario.lead(), VisaoAtendimento.POTENCIAIS).naoLidas()).isEqualTo(1);
    }

    @Test
    @DisplayName("12. o mesmo webhook duas vezes nao duplica a mensagem nem abre atendimento")
    void webhookRepetido_idempotente() {
        Cenario cenario = finalizarEConvidar("AVALIACAO", OPCOES_DOS_BOTOES);
        String id = PREFIXO + UUID.randomUUID();

        entregar(id, cenario.telefone(), "Otimo", cenario.wamidDoConvite());
        entregar(id, cenario.telefone(), "Otimo", cenario.wamidDoConvite());

        assertThat(atendimentosDo(cenario.lead())).containsExactly(cenario.atendimento());
        assertThat(jdbc.queryForObject(
                        "SELECT count(*) FROM mensagem WHERE atendimento_id = ? AND remetente_tipo = 'LEAD'",
                        Integer.class,
                        cenario.atendimento()))
                .isEqualTo(1);
    }

    // --- cenario ----------------------------------------------------------------

    private record Cenario(UUID lead, String telefone, UUID atendimento, String wamidDoConvite) {}

    /** O caso de producao: atendimento finalizado e, em seguida, o convite registrado nele. */
    private Cenario finalizarEConvidar(String origemTipo, String opcoes) {
        UUID lead = UUID.randomUUID();
        String telefone = "55619" + String.format("%08d", Math.floorMod(lead.getLeastSignificantBits(), 100_000_000L));
        jdbc.update(
                "INSERT INTO lead (id, nome, telefone, atendente_responsavel_id, status_basico,"
                        + " ultima_interacao_em, ultima_mensagem_do_lead_em)"
                        + " VALUES (?, ?, ?, ?, 'EM_ATENDIMENTO', now() - interval '1 hour', now() - interval '1 hour')",
                lead,
                PREFIXO + "cliente",
                telefone,
                ana);
        leads.add(lead);
        UUID atendimento = UUID.randomUUID();
        jdbc.update(
                "INSERT INTO atendimento (id, lead_id, atendente_id, status, iniciado_em)"
                        + " VALUES (?, ?, ?, 'EM_ATENDIMENTO', now() - interval '10 minutes')",
                atendimento,
                lead,
                ana);
        finalizar(atendimento);

        String wamid = PREFIXO + "convite-" + UUID.randomUUID();
        var corpo = new LinkedHashMap<String, Object>();
        corpo.put("wamid", wamid);
        corpo.put("conteudo", "Como foi seu atendimento? Toque em uma opção");
        corpo.put("tipo", opcoes == null ? "TEXTO" : "BOTOES");
        if (opcoes != null) {
            corpo.put("opcoes", opcoes);
        }
        if (origemTipo != null) {
            corpo.put("origemTipo", origemTipo);
        }
        ResponseEntity<String> registrado =
                postarInterno("/internal/v1/atendimentos/" + atendimento + "/mensagens-enviadas", corpo);
        assertThat(registrado.getStatusCode()).as(registrado.getBody()).isEqualTo(HttpStatus.OK);
        return new Cenario(lead, telefone, atendimento, wamid);
    }

    private void finalizar(UUID atendimento) {
        String token = ApoioAutenticacao.login(http, ApoioAutenticacao.EMAIL_GESTOR, ApoioAutenticacao.SENHA_GESTOR)
                .accessToken();
        ResponseEntity<String> resposta = ApoioAutenticacao.comToken(
                http, token, HttpMethod.POST, "/api/v1/atendimentos/" + atendimento + "/finalizar", String.class);
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
    }

    private String receber(String telefone, String texto, String contextoWamid) {
        String id = PREFIXO + UUID.randomUUID();
        entregar(id, telefone, texto, contextoWamid);
        return id;
    }

    /** Pelas portas do runtime: o endpoint do webhook e o metodo agendado do processador. */
    private void entregar(String id, String telefone, String texto, String contextoWamid) {
        String contexto = contextoWamid == null ? "" : ",\"contextoWamid\":\"" + contextoWamid + "\"";
        String payload = "{\"id\":\"" + id + "\",\"de\":\"" + telefone + "\",\"nome\":\"Cliente\",\"texto\":\""
                + texto + "\"" + contexto + "}";
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        cabecalhos.set("X-Hub-Signature-256", CanalFake.ASSINATURA_VALIDA);
        assertThat(http.postForEntity("/webhook/canal", new HttpEntity<>(payload, cabecalhos), String.class)
                        .getStatusCode())
                .isEqualTo(HttpStatus.OK);
        await().atMost(Duration.ofSeconds(15)).pollInterval(Duration.ofMillis(100)).untilAsserted(() -> {
            processador.processarPendentes();
            assertThat(jdbc.queryForObject(
                            "SELECT count(*) FROM webhook_entrada WHERE processado_em IS NULL AND esgotado_em IS NULL",
                            Integer.class))
                    .isZero();
            assertThat(jdbc.queryForObject(
                            "SELECT count(*) FROM mensagem_id_externo WHERE wamid = ?", Integer.class, id))
                    .isEqualTo(1);
        });
    }

    /** A chave fica em memoria por {@code synapse.permissoes.revalidacao}: espera a leitura nova. */
    private void ligar(boolean valor) {
        jdbc.update("UPDATE configuracao_automacao SET valor = ? WHERE chave = ?", Boolean.toString(valor), CHAVE);
        var transacao = new TransactionTemplate(gerenteDoChat);
        await().atMost(Duration.ofSeconds(5))
                .until(() -> Boolean.valueOf(valor).equals(transacao.execute(status -> convites.habilitada())));
    }

    private void definirJanela(String minutos) {
        jdbc.update(
                "UPDATE configuracao_automacao SET valor = ? WHERE chave = ?",
                minutos,
                "atendimento.resposta_avaliacao_janela_minutos");
        var transacao = new TransactionTemplate(gerenteDoChat);
        var esperada = Duration.ofMinutes(Long.parseLong(minutos));
        await().atMost(Duration.ofSeconds(5))
                .until(() -> Optional.of(esperada).equals(transacao.execute(status -> convites.janela())));
    }

    // --- leitura ----------------------------------------------------------------

    private void assertAbriuNovo(Cenario cenario, String entrada) throws Exception {
        assertThat(atendimentosDo(cenario.lead())).hasSize(2);
        assertThat(atendimentoDaMensagem(entrada)).isNotEqualTo(cenario.atendimento());
        JsonNode resolvido = atendimentoDaEntrada(entrada);
        assertThat(resolvido.path("ativo").asBoolean()).isTrue();
        assertThat(resolvido.path("respostaDeAvaliacao").asBoolean()).isFalse();
    }

    private ResponseEntity<String> postarInterno(String caminho, Object corpo) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        cabecalhos.set("X-Synapse-Token", TOKEN);
        return http.exchange(caminho, HttpMethod.POST, new HttpEntity<>(corpo, cabecalhos), String.class);
    }

    private JsonNode atendimentoDaEntrada(String id) throws Exception {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", TOKEN);
        ResponseEntity<String> resposta = http.exchange(
                "/internal/v1/mensagens-recebidas/atendimento?idExterno={id}",
                HttpMethod.GET,
                new HttpEntity<>(cabecalhos),
                String.class,
                id);
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        return json.readTree(resposta.getBody());
    }

    private CartaoAtendimento cartaoDoLead(UUID lead, VisaoAtendimento visao) {
        ApoioRls.entrarComo(ana, PapelUsuario.ATENDENTE);
        try {
            return listarPainel.executar(visao).cartoes().stream()
                    .filter(cartao -> lead.equals(cartao.leadId()))
                    .findFirst()
                    .orElseThrow();
        } finally {
            ApoioRls.sair();
        }
    }

    private List<UUID> atendimentosDo(UUID lead) {
        return jdbc.queryForList("SELECT id FROM atendimento WHERE lead_id = ?", UUID.class, lead);
    }

    private UUID atendimentoAbertoDo(UUID lead) {
        return jdbc.queryForObject(
                "SELECT id FROM atendimento WHERE lead_id = ? AND status <> 'FINALIZADO'", UUID.class, lead);
    }

    private UUID atendimentoDaMensagem(String wamid) {
        return jdbc.queryForObject(
                "SELECT atendimento_id FROM mensagem_id_externo WHERE wamid = ?", UUID.class, wamid);
    }

    private List<String> eventosDo(UUID atendimento) {
        return jdbc.queryForList(
                "SELECT payload->>'eventoTipo' FROM outbox_evento WHERE payload->>'atendimentoId' = ?"
                        + " AND payload->>'eventoTipo' IS NOT NULL",
                String.class,
                atendimento.toString());
    }

    private String statusDoLead(UUID lead) {
        return jdbc.queryForObject("SELECT status_basico::text FROM lead WHERE id = ?", String.class, lead);
    }

    private void apagarLead(UUID lead) {
        String atendimentos = "SELECT id FROM atendimento WHERE lead_id = ?";
        jdbc.update("DELETE FROM outbox_evento WHERE payload->>'leadId' = ? OR payload->>'lead_id' = ?",
                lead.toString(), lead.toString());
        jdbc.update("DELETE FROM mensagem_automacao_idempotencia WHERE atendimento_id IN (" + atendimentos + ")", lead);
        jdbc.update("DELETE FROM mensagem_origem_automacao WHERE lead_id = ?", lead);
        jdbc.update("DELETE FROM audit_log WHERE lead_id = ?", lead);
        jdbc.update("DELETE FROM evento_timeline WHERE lead_id = ?", lead);
        jdbc.update("DELETE FROM mensagem WHERE atendimento_id IN (" + atendimentos + ")", lead);
        jdbc.update("DELETE FROM atendimento WHERE lead_id = ?", lead);
        jdbc.update("DELETE FROM lead WHERE id = ?", lead);
    }
}
