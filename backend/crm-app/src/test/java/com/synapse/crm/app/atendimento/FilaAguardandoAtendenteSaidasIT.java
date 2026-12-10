package com.synapse.crm.app.atendimento;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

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
import com.synapse.crm.atendimento.application.AtendimentoRepositorio;
import com.synapse.crm.atendimento.application.VinculoDoLeadRepositorio;
import com.synapse.crm.atendimento.application.filahumano.LeituraDaFilaAguardandoHumano;
import com.synapse.crm.atendimento.infrastructure.filahumano.AgendadorDaFilaAguardandoHumano;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * E241: o item sai da fila na hora, na mesma transacao de quem mudou o atendimento (finalizar, assumir, transferir,
 * devolver para a IA, enviar mensagem), e a regra de cirurgia: quem esta fora do rodizio
 * ({@code disponivel_para_ia = false}) nunca recebe pela fila, e a transferencia explicita continua como era.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@TestPropertySource(
        properties = {
            "synapse.seguranca.token-interno=e241-saidas-token",
            "synapse.canal.whatsapp.provedor=fake"
        })
class FilaAguardandoAtendenteSaidasIT extends PostgresIT {

    private static final String TOKEN = "e241-saidas-token";
    private static final String PREFIXO = "E241S-";
    private static final String CHAVE = "ia.distribuicao.fila_aguardando_humano";
    private static final String CHAVE_VINCULADO = "ia.distribuicao.atendente_vinculado";

    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private AgendadorDaFilaAguardandoHumano agendador;
    @Autowired private LeituraDaFilaAguardandoHumano leitura;
    @Autowired private VinculoDoLeadRepositorio vinculos;
    @Autowired private AtendimentoRepositorio atendimentos;

    @Autowired
    @Qualifier(Pools.CHAT_TRANSACTION_MANAGER) private PlatformTransactionManager chatTransacoes;

    private final AtomicInteger sequencia = new AtomicInteger();
    private List<Map<String, Object>> usuariosAntes;
    private List<Map<String, Object>> disponibilidadeAntes;
    private UUID ana;
    private UUID bruno;

    @BeforeEach
    void preparar() {
        usuariosAntes = jdbc.queryForList("SELECT id, status_presenca::text AS presenca FROM usuario");
        disponibilidadeAntes = jdbc.queryForList(
                "SELECT atendente_id, disponivel_para_ia, atualizado_em FROM disponibilidade_atendente_ia");
        ana = jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, ApoioAutenticacao.EMAIL_ANA);
        bruno = jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, ApoioAutenticacao.EMAIL_BRUNO);
        jdbc.update("DELETE FROM fila_aguardando_humano");
        jdbc.update("UPDATE usuario SET status_presenca = 'OFFLINE'");
        jdbc.update("UPDATE disponibilidade_atendente_ia SET disponivel_para_ia = FALSE");
        ligar(CHAVE_VINCULADO, false);
        ligarFila(false);
    }

    @AfterEach
    void restaurar() {
        ligarFila(false);
        ligar(CHAVE_VINCULADO, false);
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
        jdbc.update("DELETE FROM usuario WHERE nome LIKE ?", PREFIXO + "%");
    }

    // --- saida imediata ------------------------------------------------------------------------------------------

    @Test
    @DisplayName("finalizar fecha o item na hora, como ATENDIMENTO_MUDOU, sem rodada")
    void finalizarFechaOItem() {
        UUID atendimento = naFila("finalizar");

        ResponseEntity<String> resposta = comoAna(HttpMethod.POST, "/api/v1/atendimentos/" + atendimento + "/finalizar", null);

        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        assertThat(motivoDeSaida(atendimento)).isEqualTo("ATENDIMENTO_MUDOU");
        assertThat(destino(atendimento)).isNull();
    }

    @Test
    @DisplayName("assumir (transferir para si) fecha o item na hora")
    void assumirFechaOItem() {
        UUID atendimento = naFila("assumir");

        ResponseEntity<String> resposta = comoAna(HttpMethod.POST, "/api/v1/atendimentos/" + atendimento + "/transferir",
                Map.of("paraAtendenteId", ana));

        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        assertThat(dono(atendimento)).isEqualTo(ana);
        assertThat(motivoDeSaida(atendimento)).isEqualTo("ATENDIMENTO_MUDOU");
    }

    @Test
    @DisplayName("transferir manualmente para um colega fecha o item na hora")
    void transferirManualFechaOItem() {
        UUID atendimento = naFila("manual");

        // Atendente nao escolhe o destino de um atendimento na IA (403); quem transfere manualmente e a gestao.
        ResponseEntity<String> resposta = comoGestor(HttpMethod.POST, "/api/v1/atendimentos/" + atendimento + "/transferir",
                Map.of("paraAtendenteId", bruno));

        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        assertThat(dono(atendimento)).isEqualTo(bruno);
        assertThat(motivoDeSaida(atendimento)).isEqualTo("ATENDIMENTO_MUDOU");
    }

    @Test
    @DisplayName("devolver para a IA um atendimento que ja esta na IA nao muda nada, mas fecha o item")
    void devolverParaAIaFechaOItem() {
        UUID atendimento = naFila("devolver");

        ResponseEntity<String> resposta = comoAna(HttpMethod.POST, "/api/v1/atendimentos/" + atendimento + "/transferir", null);

        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        assertThat(dono(atendimento)).isNull();
        assertThat(motivoDeSaida(atendimento)).isEqualTo("ATENDIMENTO_MUDOU");
    }

    @Test
    @DisplayName("devolver para a IA pela Automacao (modo-ia) tambem fecha o item")
    void modoIaDaAutomacaoFechaOItem() {
        UUID atendimento = naFila("modo-ia");

        ResponseEntity<String> resposta = internoPatch(atendimento, "/modo-ia", "modo-ia-1");

        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        assertThat(motivoDeSaida(atendimento)).isEqualTo("ATENDIMENTO_MUDOU");
    }

    @Test
    @DisplayName("enviar mensagem assume o atendimento e fecha o item na hora")
    void enviarMensagemFechaOItem() {
        UUID atendimento = naFila("mensagem");
        UUID lead = jdbc.queryForObject("SELECT lead_id FROM atendimento WHERE id = ?", UUID.class, atendimento);

        ResponseEntity<String> resposta = comoAna(HttpMethod.POST, "/api/v1/atendimentos/mensagens",
                Map.of("leadId", lead.toString(), "atendimentoId", atendimento.toString(), "conteudo", "assumo"));

        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        assertThat(dono(atendimento)).isEqualTo(ana);
        assertThat(motivoDeSaida(atendimento)).isEqualTo("ATENDIMENTO_MUDOU");
    }

    @Test
    @DisplayName("o fechamento vale na transacao de quem chamou: se ela desfaz, o item continua ativo")
    void fechamentoEhDaMesmaTransacao() {
        UUID atendimento = naFila("mesma-transacao");
        var transacao = new TransactionTemplate(chatTransacoes);

        assertThatThrownBy(() -> transacao.executeWithoutResult(estado -> {
                    assertThat(atendimentos.encerrarEsperaPorHumano(atendimento, Instant.now(), true)).isPresent();
                    throw new IllegalStateException("desfaz");
                }))
                .isInstanceOf(IllegalStateException.class);
        assertThat(motivoDeSaida(atendimento)).isNull();

        transacao.executeWithoutResult(
                estado -> assertThat(atendimentos.encerrarEsperaPorHumano(atendimento, Instant.now(), true)).isPresent());
        assertThat(motivoDeSaida(atendimento)).isEqualTo("ATENDIMENTO_MUDOU");
    }

    @Test
    @DisplayName("quem ainda aguarda nao e fechado por um evento que nao o tirou da IA")
    void quemAindaAguardaNaoFecha() {
        UUID atendimento = naFila("ainda-aguarda");
        var transacao = new TransactionTemplate(chatTransacoes);

        transacao.executeWithoutResult(
                estado -> assertThat(atendimentos.encerrarEsperaPorHumano(atendimento, Instant.now(), false)).isEmpty());

        assertThat(motivoDeSaida(atendimento)).isNull();
    }

    @Test
    @DisplayName("com a chave desligada a saida imediata nao toca na fila; ao religar, a rodada fecha o item sem transferir")
    void chaveDesligadaNaoTocaNaFilaERodadaRevalida() {
        UUID atendimento = naFila("chave-desligada");
        ligarFila(false);

        ResponseEntity<String> resposta = comoAna(HttpMethod.POST, "/api/v1/atendimentos/" + atendimento + "/finalizar", null);

        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        assertThat(motivoDeSaida(atendimento)).isNull();

        ligarFila(true);
        atendente("GERAL-REVALIDA", "ONLINE", true);
        agendador.distribuirPendentes();

        assertThat(motivoDeSaida(atendimento)).isEqualTo("ATENDIMENTO_MUDOU");
        assertThat(destino(atendimento)).isNull();
        assertThat(dono(atendimento)).isNull();
    }

    // --- cirurgia ------------------------------------------------------------------------------------------------

    @Test
    @DisplayName("cirurgia (a): fora do rodizio, online e sozinha, nao recebe pela fila; quem esta no rodizio recebe")
    void foraDoRodizioNuncaRecebePelaFila() {
        ligarFila(true);
        UUID cirurgia = atendente("CIRURGIA", "ONLINE", false);
        UUID atendimento = naFila("cirurgia-a");

        agendador.distribuirPendentes();

        assertThat(dono(atendimento)).isNull();
        assertThat(motivoDeSaida(atendimento)).isNull();

        UUID geral = atendente("GERAL", "ONLINE", true);
        agendador.distribuirPendentes();

        assertThat(dono(atendimento)).isEqualTo(geral).isNotEqualTo(cirurgia);
        assertThat(motivoDeSaida(atendimento)).isEqualTo("DISTRIBUIDO");
    }

    @Test
    @DisplayName("cirurgia (b): lead vinculado a ela, fora do rodizio, cai na fila geral e ela nao e escolhida")
    void vinculadoForaDoRodizioNaoRecebePelaFila() {
        ligarFila(true);
        ligar(CHAVE_VINCULADO, true);
        Awaitility.await().atMost(Duration.ofSeconds(10)).until(vinculos::habilitado);
        UUID atendimento = naFila("cirurgia-b");
        UUID cirurgia = atendente("CIRURGIA-V", "ONLINE", false);
        UUID geral = atendente("GERAL-V", "ONLINE", true);
        jdbc.update("INSERT INTO lead_atendente_vinculado (lead_id, atendente_id, origem)"
                + " SELECT lead_id, ?, 'TRANSFERENCIA' FROM atendimento WHERE id = ?", cirurgia, atendimento);

        agendador.distribuirPendentes();

        assertThat(dono(atendimento)).isEqualTo(geral).isNotEqualTo(cirurgia);
        assertThat(destino(atendimento)).isEqualTo(geral);
    }

    @Test
    @DisplayName("cirurgia (c): transferencia explicita tira o item da fila na hora e o job nunca mais o toca")
    void transferenciaExplicitaTiraDaFilaEOJobNaoToca() {
        ligarFila(true);
        UUID cirurgia = atendente("CIRURGIA-C", "OFFLINE", false);
        UUID atendimento = naFila("cirurgia-c");

        ResponseEntity<String> resposta = internoPost(atendimento, "/transferir", "cirurgia-c-1",
                Map.of("atendenteId", cirurgia));

        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        assertThat(dono(atendimento)).isEqualTo(cirurgia);
        assertThat(motivoDeSaida(atendimento)).isEqualTo("ATENDIMENTO_MUDOU");
        Timestamp saiuEm = saiuEm(atendimento);

        atendente("GERAL-C", "ONLINE", true);
        agendador.distribuirPendentes();
        agendador.distribuirPendentes();

        assertThat(dono(atendimento)).isEqualTo(cirurgia);
        assertThat(motivoDeSaida(atendimento)).isEqualTo("ATENDIMENTO_MUDOU");
        assertThat(saiuEm(atendimento)).isEqualTo(saiuEm);
        assertThat(destino(atendimento)).isNull();
        assertThat(transferenciasNaTimeline(atendimento)).isEqualTo(1);
    }

    @Test
    @DisplayName("cirurgia (d): a transferencia explicita continua igual com ela offline, com a chave ligada ou desligada")
    void transferenciaExplicitaNaoMudaComAChave() {
        UUID cirurgia = atendente("CIRURGIA-D", "OFFLINE", false);
        for (boolean ligada : new boolean[] {false, true}) {
            ligarFila(ligada);
            UUID atendimento = atendimentoNaIa("cirurgia-d-" + ligada);

            ResponseEntity<String> resposta = internoPost(atendimento, "/transferir", "cirurgia-d-" + ligada,
                    Map.of("atendenteId", cirurgia));

            assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
            // Os campos aditivos do E242 (expediente e ferias) sao conferidos em FeriasNaDistribuicaoIT.
            assertThat(resposta.getBody()).startsWith(
                    "{\"atendimentoId\":\"" + atendimento + "\",\"atendenteId\":\"" + cirurgia
                            + "\",\"status\":\"EM_ATENDIMENTO\",\"dentroDoExpediente\":");
            assertThat(resposta.getBody()).endsWith(",\"redirecionadoPorFerias\":false,\"destinoEmFerias\":false}");
            assertThat(dono(atendimento)).isEqualTo(cirurgia);
            assertThat(linhasNaFila()).isZero();
        }
    }

    // --- apoio ---------------------------------------------------------------------------------------------------

    /** Pelo endpoint novo, como a Automacao faz: todos os usuarios estao offline, entao o atendimento entra na fila. */
    private UUID naFila(String marcador) {
        ligarFila(true);
        UUID atendimento = atendimentoNaIa(marcador);
        ResponseEntity<String> resposta = internoPost(atendimento, "/aguardar-atendente", "fila-" + atendimento, null);
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.ACCEPTED);
        assertThat(motivoDeSaida(atendimento)).isNull();
        assertThat(linhasNaFila()).isEqualTo(1);
        return atendimento;
    }

    private UUID atendente(String marcador, String presenca, boolean disponivelParaIa) {
        UUID id = UUID.randomUUID();
        String senha = jdbc.queryForObject("SELECT senha_hash FROM usuario WHERE papel = 'GESTOR' LIMIT 1", String.class);
        jdbc.update("INSERT INTO usuario (id,nome,email,senha_hash,papel,status_presenca,ativo)"
                        + " VALUES (?,?,?,?,'ATENDENTE',CAST(? AS status_presenca),TRUE)",
                id, PREFIXO + marcador, id + "@e241.invalid", senha, presenca);
        jdbc.update("INSERT INTO disponibilidade_atendente_ia (atendente_id,disponivel_para_ia) VALUES (?,?)",
                id, disponivelParaIa);
        return id;
    }

    private UUID atendimentoNaIa(String marcador) {
        UUID lead = UUID.randomUUID();
        jdbc.update("INSERT INTO lead (id,nome,telefone,status_basico,ultima_interacao_em,ultima_mensagem_do_lead_em)"
                        + " VALUES (?,?,?,'IA'::status_basico_lead,now(),now())",
                lead, PREFIXO + marcador, "55619241" + String.format("%05d", sequencia.incrementAndGet()));
        UUID atendimento = UUID.randomUUID();
        jdbc.update("INSERT INTO atendimento (id,lead_id,status,iniciado_em) VALUES (?,?,'EM_IA'::status_atendimento,now())",
                atendimento, lead);
        return atendimento;
    }

    private void ligar(String chave, boolean valor) {
        jdbc.update("UPDATE configuracao_automacao SET valor = ? WHERE chave = ?", Boolean.toString(valor), chave);
    }

    private void ligarFila(boolean ligada) {
        ligar(CHAVE, ligada);
        Awaitility.await().atMost(Duration.ofSeconds(10)).until(() -> leitura.habilitada() == ligada);
    }

    private UUID dono(UUID atendimento) {
        return jdbc.queryForObject("SELECT atendente_id FROM atendimento WHERE id = ?", UUID.class, atendimento);
    }

    private String motivoDeSaida(UUID atendimento) {
        return jdbc.queryForObject("SELECT motivo_saida FROM fila_aguardando_humano WHERE atendimento_id = ?",
                String.class, atendimento);
    }

    private UUID destino(UUID atendimento) {
        return jdbc.queryForObject("SELECT atendente_destino_id FROM fila_aguardando_humano WHERE atendimento_id = ?",
                UUID.class, atendimento);
    }

    private Timestamp saiuEm(UUID atendimento) {
        return jdbc.queryForObject("SELECT saiu_em FROM fila_aguardando_humano WHERE atendimento_id = ?",
                Timestamp.class, atendimento);
    }

    private int linhasNaFila() {
        return jdbc.queryForObject("SELECT count(*) FROM fila_aguardando_humano", Integer.class);
    }

    private int transferenciasNaTimeline(UUID atendimento) {
        return jdbc.queryForObject("SELECT count(*) FROM evento_timeline WHERE tipo = 'ATENDIMENTO_TRANSFERIDO'"
                        + " AND lead_id = (SELECT lead_id FROM atendimento WHERE id = ?)",
                Integer.class, atendimento);
    }

    private ResponseEntity<String> comoAna(HttpMethod metodo, String url, Object corpo) {
        return como(ApoioAutenticacao.EMAIL_ANA, ApoioAutenticacao.SENHA_ATENDENTE, metodo, url, corpo);
    }

    private ResponseEntity<String> comoGestor(HttpMethod metodo, String url, Object corpo) {
        return como(ApoioAutenticacao.EMAIL_GESTOR, ApoioAutenticacao.SENHA_GESTOR, metodo, url, corpo);
    }

    private ResponseEntity<String> como(String email, String senha, HttpMethod metodo, String url, Object corpo) {
        String token = ApoioAutenticacao.login(http, email, senha).accessToken();
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(token);
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(url, metodo, new HttpEntity<>(corpo, cabecalhos), String.class);
    }

    private ResponseEntity<String> internoPost(UUID atendimento, String caminho, String chave, Object corpo) {
        return interno(HttpMethod.POST, atendimento, caminho, chave, corpo);
    }

    private ResponseEntity<String> internoPatch(UUID atendimento, String caminho, String chave) {
        return interno(HttpMethod.PATCH, atendimento, caminho, chave, null);
    }

    private ResponseEntity<String> interno(HttpMethod metodo, UUID atendimento, String caminho, String chave, Object corpo) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", TOKEN);
        cabecalhos.set("Idempotency-Key", chave);
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange("/internal/v1/atendimentos/" + atendimento + caminho, metodo,
                new HttpEntity<>(corpo, cabecalhos), String.class);
    }
}
