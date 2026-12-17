package com.synapse.crm.atendimento.infrastructure.canal;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.SynapseCrmApplication;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;
import com.synapse.crm.atendimento.application.MensagemRepositorio.StatusDeEntregaAplicado;
import com.synapse.crm.atendimento.application.WebhookEntrada;
import com.synapse.crm.atendimento.application.reenvio.AgendarReenvioAutomaticoUseCase;
import com.synapse.crm.atendimento.domain.canal.CanalGateway;
import com.synapse.crm.atendimento.domain.canal.ResultadoDeEnvio;
import com.synapse.crm.atendimento.domain.evento.MudancaDeStatusDeEntrega;
import com.synapse.crm.atendimento.domain.mensagem.StatusEntrega;
import com.synapse.crm.atendimento.infrastructure.outbox.PublicadorDaOutbox;
import com.synapse.crm.atendimento.infrastructure.webhook.ProcessadorDeWebhookEntrada;
import com.synapse.crm.sharedkernel.identidade.ContextoDeServico;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * E251: DeliveryCallback "Phone number does not exist" da Z-API agenda UM reenvio automatico pela
 * propria outbox, sobre a mesma mensagem, e a segunda falha e final.
 */
@SpringBootTest(classes = SynapseCrmApplication.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@Import(ZApiReenvioAutomaticoIT.ConfiguracaoLocal.class)
@RecordApplicationEvents
@TestPropertySource(properties = {"synapse.canal.whatsapp.provedor=z-api", "synapse.canal.whatsapp.numero-principal=ZAPI-REENVIO-A",
        "synapse.canal.z-api.habilitado=false"})
class ZApiReenvioAutomaticoIT extends PostgresIT {
    private static final String INSTANCIA = "ZAPI-REENVIO-A";
    private static final String PREFIXO = "ZAPI-REENVIO-";
    private static final String NAO_EXISTE = "Phone number does not exist";
    private static final String CODIGO = "NUMERO_NAO_ENCONTRADO_NO_WHATSAPP";

    @TestConfiguration(proxyBeanMethods = false) static class ConfiguracaoLocal {
        @Bean ZApiWebhookTradutor tradutorLocal(ObjectMapper json) { return new ZApiWebhookTradutor(json, INSTANCIA, "WHATSAPP"); }
        @Bean Simulador simulador() { return new Simulador(); }
    }

    /** Cada despacho devolve identidades externas novas, como a Z-API faz a cada envio. */
    static class Simulador implements CanalGateway {
        final ConcurrentHashMap<String, Integer> despachosPorMensagem = new ConcurrentHashMap<>();
        @Override public String provedor() { return "z-api"; }
        @Override public boolean aceitaTextoLivre(Optional<Instant> ultima, Instant agora) { return true; }
        @Override public boolean exigeTemplateForaDaJanela() { return false; }
        @Override public AutenticacaoDoCanal verificarAutenticacao() { return AutenticacaoDoCanal.aceita(); }
        @Override public ResultadoDeEnvio enviar(Envio envio) {
            int tentativa = despachosPorMensagem.merge(envio.mensagemId().toString(), 1, Integer::sum);
            return new ResultadoDeEnvio.Enfileirado(INSTANCIA, "z-" + envio.mensagemId() + "-" + tentativa, "w-" + envio.mensagemId() + "-" + tentativa);
        }
        int despachos() { return despachosPorMensagem.values().stream().mapToInt(Integer::intValue).sum(); }
        @Override public MidiaRecebida baixarMidiaRecebida(String referencia) { throw new UnsupportedOperationException(); }
    }

    @Autowired JdbcTemplate jdbc;
    @Autowired TestRestTemplate http;
    @Autowired ObjectMapper json;
    @Autowired WebhookEntrada entrada;
    @Autowired ProcessadorDeWebhookEntrada processador;
    @Autowired PublicadorDaOutbox publicador;
    @Autowired ZApiWebhookTradutor tradutor;
    @Autowired Simulador simulador;
    @Autowired ApplicationEvents eventos;
    @Autowired AgendarReenvioAutomaticoUseCase agendar;
    @Autowired @Qualifier(Pools.CHAT_TRANSACTION_MANAGER) PlatformTransactionManager gerente;
    UUID lead;
    UUID atendimento;
    HttpHeaders headers;

    @BeforeEach void preparar() {
        limpar();
        simulador.despachosPorMensagem.clear();
        UUID ana = jdbc.queryForObject("SELECT id FROM usuario WHERE email='ana@dev.local'", UUID.class);
        UUID canal = UUID.randomUUID(), credencial = UUID.randomUUID();
        lead = UUID.randomUUID(); atendimento = UUID.randomUUID();
        jdbc.update("INSERT INTO canal(id,nome,tipo) VALUES (?,?,'WHATSAPP')", canal, PREFIXO + canal);
        jdbc.update("INSERT INTO canal_credencial(id,canal_id,numero,identificador_externo,token_ref,ativo) VALUES (?,?,'5561999990000',?,'secret://teste',true)", credencial, canal, INSTANCIA);
        jdbc.update("INSERT INTO lead(id,nome,telefone,atendente_responsavel_id,status_basico,ultima_interacao_em,ultima_mensagem_do_lead_em) VALUES (?,?, '5561999990000',?,'EM_ATENDIMENTO',now(),now())", lead, PREFIXO + lead, ana);
        jdbc.update("INSERT INTO atendimento(id,lead_id,canal_credencial_id,atendente_id,status) VALUES (?,?,?,?,'EM_ATENDIMENTO')", atendimento, lead, credencial, ana);
        headers = new HttpHeaders();
        headers.setBearerAuth(ApoioAutenticacao.login(http, ApoioAutenticacao.EMAIL_ANA, ApoioAutenticacao.SENHA_ATENDENTE).accessToken());
        headers.setContentType(MediaType.APPLICATION_JSON);
    }
    @AfterEach void depois() { limpar(); }

    @Test void falhaNumeroNaoEncontradoAgendaUmReenvioPelaMesmaMensagemEOEntregaDepoisDoAtraso() {
        UUID mensagem = enviarEPublicar();

        falhar(mensagem, 1);

        // Mesma bolha: continua uma unica mensagem, que volta a PENDENTE com a marca do reenvio automatico.
        assertThat(estado(mensagem)).isEqualTo("PENDENTE");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM mensagem WHERE atendimento_id=?", Integer.class, atendimento)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT jsonb_exists(erro_entrega,'reenvioAutomatico') FROM mensagem WHERE id=?", Boolean.class, mensagem)).isTrue();
        assertThat(eventos.stream(MudancaDeStatusDeEntrega.class).filter(e -> e.mensagemId().equals(mensagem))
                .anyMatch(e -> "PENDENTE".equals(e.statusEntrega()) && e.reenvioAutomatico())).isTrue();

        // Ainda nao venceu: o publicador nao despacha de novo.
        assertThat(tentativasAgendadas(mensagem)).isEqualTo(1);
        publicador.publicarPendentes();
        assertThat(simulador.despachos()).isEqualTo(1);

        // Venceu: a tentativa sai pelo caminho normal da outbox, sem mensagem nova.
        vencer(mensagem);
        publicador.publicarPendentes();
        assertThat(simulador.despachos()).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM mensagem WHERE atendimento_id=?", Integer.class, atendimento)).isEqualTo(1);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM mensagem_correlacao_canal WHERE mensagem_id=? AND namespace='WHATSAPP'", Integer.class, mensagem)).isEqualTo(2);

        // A nova identidade externa confirma a mesma mensagem.
        confirmar(mensagem, 2);
        assertThat(estado(mensagem)).isEqualTo("ENVIADO");
    }

    @Test void segundaFalhaEFinalESemTerceiraTentativa() {
        UUID mensagem = enviarEPublicar();
        falhar(mensagem, 1);
        vencer(mensagem);
        publicador.publicarPendentes();
        assertThat(simulador.despachos()).isEqualTo(2);

        falhar(mensagem, 2);

        assertThat(estado(mensagem)).isEqualTo("FALHOU");
        assertThat(jdbc.queryForObject("SELECT erro_entrega->>'titulo' FROM mensagem WHERE id=?", String.class, mensagem)).isEqualTo(CODIGO);
        assertThat(tentativasAgendadas(mensagem)).isEqualTo(1);
        publicador.publicarPendentes();
        assertThat(simulador.despachos()).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM mensagem WHERE atendimento_id=?", Integer.class, atendimento)).isEqualTo(1);
    }

    @Test void duasExecucoesDoAgendamentoGeramUmUnicoReenvio() {
        UUID mensagem = enviarEPublicar();
        falhar(mensagem, 1);
        // Outra replica processando o mesmo evento: a mensagem ja esta reaberta e marcada; nada novo e agendado.
        executarAgendamentoComoServico(mensagem);
        executarAgendamentoComoServico(mensagem);
        assertThat(tentativasAgendadas(mensagem)).isEqualTo(1);
        vencer(mensagem);
        publicador.publicarPendentes(); publicador.publicarPendentes();
        assertThat(simulador.despachos()).isEqualTo(2);
    }

    @Test void reenvioSobreviveAoRestartPorqueOAgendamentoEstaNoBanco() {
        UUID mensagem = enviarEPublicar();
        falhar(mensagem, 1);
        // "Restart": nada em memoria; o que existe e so a linha da outbox, que qualquer processo ou replica pega.
        assertThat(jdbc.queryForObject("SELECT proxima_tentativa_em > now() FROM outbox_evento WHERE payload->>'reenvioAutomatico'='true'", Boolean.class)).isTrue();
        assertThat(jdbc.queryForObject("SELECT publicado_em IS NULL AND esgotado_em IS NULL FROM outbox_evento WHERE payload->>'reenvioAutomatico'='true'", Boolean.class)).isTrue();
        vencer(mensagem);
        publicador.publicarPendentes();
        assertThat(simulador.despachos()).isEqualTo(2);
    }

    @Test void mensagemDaAutomacaoNaoAgenda() {
        UUID mensagem = enviarEPublicar();
        jdbc.update("UPDATE mensagem SET remetente_tipo='IA' WHERE id=?", mensagem);
        falhar(mensagem, 1);
        assertThat(estado(mensagem)).isEqualTo("FALHOU");
        assertThat(tentativasAgendadas(mensagem)).isZero();
    }

    @Test void falhaDepoisDeDezMinutosNaoAgenda() {
        UUID mensagem = enviarEPublicar();
        envelhecer(mensagem, "11 minutes");
        falhar(mensagem, 1);
        assertThat(estado(mensagem)).isEqualTo("FALHOU");
        assertThat(tentativasAgendadas(mensagem)).isZero();
    }

    @Test void mensagemJaReenviadaManualmenteNaoAgenda() {
        UUID mensagem = enviarEPublicar();
        enviar("Teste sintetico");
        falhar(mensagem, 1);
        assertThat(estado(mensagem)).isEqualTo("FALHOU");
        assertThat(tentativasAgendadas(mensagem)).isZero();
    }

    @Test void atendimentoFinalizadoNaoAgenda() {
        UUID mensagem = enviarEPublicar();
        jdbc.update("UPDATE atendimento SET status='FINALIZADO' WHERE id=?", atendimento);
        falhar(mensagem, 1);
        assertThat(estado(mensagem)).isEqualTo("FALHOU");
        assertThat(tentativasAgendadas(mensagem)).isZero();
    }

    @Test void outroErroDoFornecedorGravaCodigoGenericoESemReenvio() {
        UUID mensagem = enviarEPublicar();
        callback(mensagem, 1, "erro qualquer 5561999990000");
        assertThat(estado(mensagem)).isEqualTo("FALHOU");
        String erro = jdbc.queryForObject("SELECT erro_entrega::text FROM mensagem WHERE id=?", String.class, mensagem);
        assertThat(erro).contains("ENVIO_RECUSADO_PELO_CANAL").doesNotContain("5561999990000").doesNotContain("erro qualquer");
        assertThat(tentativasAgendadas(mensagem)).isZero();
    }

    @Test void callbackQueChegaAntesDaCorrelacaoCaiNoCodigoGenericoESemReenvio() {
        UUID mensagem = enviar("Teste sintetico");
        // Antes do despacho nao ha vinculo: o status fica guardado so como observacao, sem o motivo.
        callback(mensagem, 1, NAO_EXISTE);
        assertThat(estado(mensagem)).isEqualTo("PENDENTE");
        publicador.publicarPendentes();
        assertThat(estado(mensagem)).isEqualTo("FALHOU");
        assertThat(jdbc.queryForObject("SELECT erro_entrega->>'titulo' FROM mensagem WHERE id=?", String.class, mensagem)).isEqualTo("ENVIO_RECUSADO_PELO_CANAL");
        assertThat(tentativasAgendadas(mensagem)).isZero();
        assertThat(simulador.despachos()).isEqualTo(1);
    }

    private void executarAgendamentoComoServico(UUID mensagem) {
        ContextoDeServico.executarComo("teste-agendamento", () -> agendar.executar(
                new StatusDeEntregaAplicado(mensagem, atendimento, lead, StatusEntrega.FALHOU), CODIGO));
    }

    private UUID enviarEPublicar() {
        UUID mensagem = enviar("Teste sintetico");
        publicador.publicarPendentes();
        assertThat(simulador.despachos()).isEqualTo(1);
        return mensagem;
    }
    private UUID enviar(String conteudo) {
        headers.set("Idempotency-Key", UUID.randomUUID().toString());
        var r = http.postForEntity("/api/v1/atendimentos/mensagens", new HttpEntity<>(Map.of("leadId", lead, "atendimentoId", atendimento, "conteudo", conteudo), headers), Map.class);
        assertThat(r.getStatusCode()).isEqualTo(HttpStatus.OK);
        return UUID.fromString(r.getBody().get("mensagemId").toString());
    }
    private void falhar(UUID mensagem, int tentativa) { callback(mensagem, tentativa, NAO_EXISTE); }
    private void confirmar(UUID mensagem, int tentativa) { callback(mensagem, tentativa, null); }
    private void callback(UUID mensagem, int tentativa, String erro) {
        ObjectNode payload = fixture("delivery.json");
        payload.put("messageId", "w-" + mensagem + "-" + tentativa).put("zaapId", "z-" + mensagem + "-" + tentativa);
        if (erro != null) payload.put("error", erro);
        injetar(payload.toString()); processador.processarPendentes();
    }
    private boolean injetar(String payload) {
        return ContextoDeServico.buscarComo("fixture-local-sem-endpoint", () -> new TransactionTemplate(gerente).execute(s ->
                entrada.registrarSeNovo(tradutor.idsExternos(payload).getFirst(), "z-api", payload, Instant.now())));
    }
    private void vencer(UUID mensagem) {
        jdbc.update("UPDATE outbox_evento SET proxima_tentativa_em = now() - interval '1 second' WHERE payload->>'mensagemId'=? AND payload->>'reenvioAutomatico'='true'", mensagem.toString());
    }
    /**
     * Move o envio para o passado. Os vinculos da correlacao apontam para (id, enviado_em) por FK, entao saem,
     * a mensagem muda de data e eles voltam apontando para a data nova.
     */
    private void envelhecer(UUID mensagem, String intervalo) {
        var vinculos = jdbc.queryForList(
                "SELECT provedor, instancia, namespace, id_externo, atendimento_id FROM mensagem_correlacao_canal WHERE mensagem_id=?", mensagem);
        jdbc.update("DELETE FROM mensagem_correlacao_canal WHERE mensagem_id=?", mensagem);
        jdbc.update("UPDATE mensagem SET enviado_em = enviado_em - ?::interval WHERE id=?", intervalo, mensagem);
        for (var v : vinculos) {
            jdbc.update("""
                    INSERT INTO mensagem_correlacao_canal (provedor, instancia, namespace, id_externo, mensagem_id, mensagem_enviada_em, atendimento_id)
                    SELECT ?, ?, ?, ?, m.id, m.enviado_em, m.atendimento_id FROM mensagem m WHERE m.id = ?
                    """, v.get("provedor"), v.get("instancia"), v.get("namespace"), v.get("id_externo"), mensagem);
        }
    }
    private int tentativasAgendadas(UUID mensagem) {
        return jdbc.queryForObject("SELECT count(*) FROM outbox_evento WHERE payload->>'mensagemId'=? AND payload->>'reenvioAutomatico'='true'", Integer.class, mensagem.toString());
    }
    private String estado(UUID id) { return jdbc.queryForObject("SELECT status_entrega::text FROM mensagem WHERE id=?", String.class, id); }
    private ObjectNode fixture(String nome) {
        try (var entrada = getClass().getResourceAsStream("/z-api/" + nome)) {
            ObjectNode payload = (ObjectNode) json.readTree(entrada); payload.put("instanceId", INSTANCIA); return payload;
        } catch (java.io.IOException e) { throw new IllegalStateException("FIXTURE_INVALIDA", e); }
    }
    private void limpar() {
        jdbc.update("DELETE FROM webhook_entrada"); jdbc.update("DELETE FROM outbox_evento");
        jdbc.update("DELETE FROM mensagem_correlacao_canal WHERE instancia LIKE 'ZAPI-REENVIO-%'");
        for (String tabela : List.of("evento_timeline", "audit_log")) jdbc.update("DELETE FROM " + tabela + " WHERE lead_id IN (SELECT id FROM lead WHERE nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM mensagem WHERE atendimento_id IN (SELECT a.id FROM atendimento a JOIN lead l ON l.id=a.lead_id WHERE l.nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM mensagem_envio_idempotencia WHERE atendimento_id IN (SELECT a.id FROM atendimento a JOIN lead l ON l.id=a.lead_id WHERE l.nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM atendimento WHERE lead_id IN (SELECT id FROM lead WHERE nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM lead WHERE nome LIKE ?", PREFIXO + "%");
        jdbc.update("DELETE FROM canal_credencial WHERE canal_id IN (SELECT id FROM canal WHERE nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM canal WHERE nome LIKE ?", PREFIXO + "%");
    }
}
