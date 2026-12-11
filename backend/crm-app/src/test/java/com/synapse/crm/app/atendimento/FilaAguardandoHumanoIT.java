package com.synapse.crm.app.atendimento;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import javax.sql.DataSource;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.awaitility.Awaitility;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.core.io.ClassPathResource;
import org.springframework.dao.DataAccessException;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import org.springframework.transaction.support.TransactionTemplate;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;
import com.synapse.crm.atendimento.application.VinculoDoLeadRepositorio;
import com.synapse.crm.atendimento.application.filahumano.LeituraDaFilaAguardandoHumano;
import com.synapse.crm.atendimento.infrastructure.filahumano.AgendadorDaFilaAguardandoHumano;
import com.synapse.crm.equipe.application.permissao.ResolvedorDePermissoesEfetivas;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Fila "aguardando humano": o 202 do {@code transferir-proximo-humano}, a rodada de distribuicao, as listagens e as
 * protecoes da tabela. O agendador fica desligado nos ITs, entao a rodada e chamada pelo proprio metodo
 * {@code @Scheduled}.
 */
@ExtendWith(OutputCaptureExtension.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@TestPropertySource(
        properties = {
            "synapse.seguranca.token-interno=e238-token",
            "synapse.canal.whatsapp.provedor=fake"
        })
class FilaAguardandoHumanoIT extends PostgresIT {

    private static final String TOKEN = "e238-token";
    private static final String PREFIXO = "E238-";
    private static final String CHAVE = "ia.distribuicao.fila_aguardando_humano";
    private static final String CHAVE_SEQUENCIAL = "ia.distribuicao.sequencial";
    private static final String CHAVE_VINCULADO = "ia.distribuicao.atendente_vinculado";
    private static final String MARCADOR = "[FILA_AGUARDANDO_ATENDENTE]";

    @Autowired private TestRestTemplate http;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ObjectMapper json;
    @Autowired private AgendadorDaFilaAguardandoHumano agendador;
    @Autowired private LeituraDaFilaAguardandoHumano leitura;
    @Autowired private VinculoDoLeadRepositorio vinculos;
    @Autowired private ResolvedorDePermissoesEfetivas flags;

    @Autowired
    @Qualifier(Pools.CHAT_DATA_SOURCE) private DataSource chatDataSource;

    private final AtomicInteger sequencia = new AtomicInteger();
    private List<Map<String, Object>> usuariosAntes;
    private List<Map<String, Object>> disponibilidadeAntes;
    private String estrategiaAntes;

    @BeforeEach
    void preparar() {
        usuariosAntes = jdbc.queryForList("SELECT id, status_presenca::text AS presenca FROM usuario");
        disponibilidadeAntes = jdbc.queryForList(
                "SELECT atendente_id, disponivel_para_ia, atualizado_em FROM disponibilidade_atendente_ia");
        estrategiaAntes = jdbc.queryForObject(
                "SELECT valor FROM configuracao_automacao WHERE chave = ?", String.class, CHAVE_SEQUENCIAL);
        jdbc.update("DELETE FROM fila_aguardando_humano");
        jdbc.update("UPDATE usuario SET status_presenca = 'OFFLINE'");
        jdbc.update("UPDATE disponibilidade_atendente_ia SET disponivel_para_ia = FALSE");
        // "Ninguem online" exige alguem no rodizio e offline; sem este, o motivo depende do que outro IT deixou no banco.
        atendente("base", "OFFLINE", null);
        configurar(CHAVE_SEQUENCIAL, false);
        ligarVinculado(false);
        ligarSetores(false);
        ligarFila(false);
    }

    @AfterEach
    void restaurar() {
        ligarFila(false);
        ligarVinculado(false);
        ligarSetores(false);
        jdbc.update("DELETE FROM fila_aguardando_humano");
        String leads = "(SELECT id FROM lead WHERE nome LIKE '" + PREFIXO + "%')";
        jdbc.update("DELETE FROM comando_automacao_idempotencia WHERE atendimento_id IN"
                + " (SELECT id FROM atendimento WHERE lead_id IN " + leads + ")");
        jdbc.update("DELETE FROM outbox_evento WHERE payload->>'leadId' IN (SELECT id::text FROM lead WHERE nome LIKE ?)",
                PREFIXO + "%");
        jdbc.update("DELETE FROM audit_log WHERE lead_id IN " + leads);
        jdbc.update("DELETE FROM evento_timeline WHERE lead_id IN " + leads);
        jdbc.update("DELETE FROM mensagem WHERE atendimento_id IN (SELECT id FROM atendimento WHERE lead_id IN " + leads + ")");
        jdbc.update("DELETE FROM atendimento WHERE lead_id IN " + leads);
        jdbc.update("DELETE FROM lead WHERE nome LIKE ?", PREFIXO + "%");
        jdbc.update("DELETE FROM usuario_setor WHERE setor_id IN (SELECT id FROM setor WHERE nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM setor WHERE nome LIKE ?", PREFIXO + "%");
        jdbc.update("DELETE FROM disponibilidade_atendente_ia");
        for (Map<String, Object> linha : disponibilidadeAntes) {
            jdbc.update("INSERT INTO disponibilidade_atendente_ia(atendente_id, disponivel_para_ia, atualizado_em)"
                    + " VALUES (?,?,?)", linha.get("atendente_id"), linha.get("disponivel_para_ia"), linha.get("atualizado_em"));
        }
        for (Map<String, Object> linha : usuariosAntes) {
            jdbc.update("UPDATE usuario SET status_presenca = CAST(? AS status_presenca) WHERE id = ?",
                    linha.get("presenca"), linha.get("id"));
        }
        jdbc.update("UPDATE configuracao_automacao SET valor = ? WHERE chave = ?", estrategiaAntes, CHAVE_SEQUENCIAL);
        jdbc.update("DELETE FROM usuario WHERE nome LIKE ?", PREFIXO + "%");
    }

    // --- a chave -------------------------------------------------------------------------------------------------

    @Test
    @DisplayName("a chave e BOOLEAN, nasce false e e servida pelo contrato interno")
    void chaveNasceDesligadaEApareceNoContratoInterno() {
        assertThat(jdbc.queryForObject("SELECT tipo FROM configuracao_automacao WHERE chave = ?", String.class, CHAVE))
                .isEqualTo("BOOLEAN");

        assertThat(getInterno("/internal/v1/automation-config/" + CHAVE).getBody()).contains("false");
        assertThat(getInterno("/internal/v1/automation-config").getBody()).contains(CHAVE);
    }

    @Test
    @DisplayName("reexecutar o INSERT da migration nao desliga uma chave ja ligada")
    void reexecutarAMigrationNaoMudaChaveLigada() throws IOException {
        String migration = new ClassPathResource("db/migration/V139__fila_aguardando_humano.sql")
                .getContentAsString(StandardCharsets.UTF_8);
        int inicio = migration.indexOf("INSERT INTO configuracao_automacao");
        String insert = migration.substring(inicio, migration.indexOf("DO NOTHING;", inicio) + "DO NOTHING".length());
        jdbc.update("UPDATE configuracao_automacao SET valor = 'true' WHERE chave = ?", CHAVE);

        jdbc.update(insert);

        assertThat(jdbc.queryForObject("SELECT valor FROM configuracao_automacao WHERE chave = ?", String.class, CHAVE))
                .isEqualTo("true");
    }

    // --- o endpoint ----------------------------------------------------------------------------------------------

    /** O {@code transferir-proximo-humano} responde igual com a chave desligada ou ligada, e nunca enfileira. */
    @Test
    @DisplayName("transferir-proximo-humano: mesmo 409 e mesmo 200 com a chave desligada e ligada, e nada entra na fila")
    void proximoHumanoNaoMudaComAChaveLigadaOuDesligada() throws Exception {
        UUID atendente = atendente("A", "OFFLINE", null);
        UUID atendimento = atendimentoNaIa("proximo-humano");
        String recusaEsperada = """
                {"type":"about:blank","title":"Operacao nao pode ser aplicada","status":409,
                 "detail":"nenhum atendente esta online e disponivel para receber a conversa",
                 "instance":"/internal/v1/atendimentos/%s/transferir-proximo-humano",
                 "motivo":"SEM_ATENDENTE_ONLINE"}
                """.formatted(atendimento);

        ResponseEntity<String> desligada = proximoHumano(atendimento, "ph-1");
        ligarFila(true);
        ResponseEntity<String> ligada = proximoHumano(atendimento, "ph-2");

        assertThat(desligada.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(ligada.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(json.readTree(desligada.getBody())).isEqualTo(json.readTree(recusaEsperada));
        assertThat(json.readTree(ligada.getBody())).isEqualTo(json.readTree(recusaEsperada));
        assertThat(linhasNaFila()).isZero();

        presenca(atendente, "ONLINE");
        ResponseEntity<String> transferido = proximoHumano(atendimento, "ph-3");

        assertThat(transferido.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(semCamposDeDistribuicao(transferido.getBody())).isEqualTo(json.readTree(
                "{\"atendimentoId\":\"" + atendimento + "\",\"atendenteId\":\"" + atendente
                        + "\",\"status\":\"EM_ATENDIMENTO\"}"));
        assertThat(linhasNaFila()).isZero();
    }

    @Test
    @DisplayName("aguardar-atendente com a chave desligada: 409 FUNCIONALIDADE_DESABILITADA e nada gravado")
    void aguardarDesligadoRecusaSemGravar() throws Exception {
        atendente("A", "OFFLINE", null);
        UUID atendimento = atendimentoNaIa("desligada");

        ResponseEntity<String> recusa = aguardar(atendimento, "desligada-1");

        assertThat(recusa.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        JsonNode corpo = json.readTree(recusa.getBody());
        assertThat(corpo.path("motivo").asText()).isEqualTo("FUNCIONALIDADE_DESABILITADA");
        assertThat(corpo.path("instance").asText())
                .isEqualTo("/internal/v1/atendimentos/" + atendimento + "/aguardar-atendente");
        assertThat(linhasNaFila()).isZero();
        assertThat(reservasDeIdempotencia(atendimento)).isZero();
        assertThat(dono(atendimento)).isNull();
    }

    @Test
    @DisplayName("ligada sem ninguem online: 202 primeiraVez; repetir mantem a posicao; a mesma chave devolve a resposta original")
    void ligadaEnfileiraEUmaRepeticaoNaoDuplica(CapturedOutput saida) throws Exception {
        ligarFila(true);
        atendente("A", "OFFLINE", null);
        UUID atendimento = atendimentoNaIa("enfileira");

        ResponseEntity<String> primeira = aguardar(atendimento, "fila-1");
        ResponseEntity<String> segunda = aguardar(atendimento, "fila-2");
        ResponseEntity<String> retry = aguardar(atendimento, "fila-1");

        assertThat(primeira.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        JsonNode corpo = json.readTree(primeira.getBody());
        assertThat(semCamposDeDistribuicao(primeira.getBody()).fieldNames()).toIterable()
                .containsExactly("resultado", "atendimentoId", "aguardandoDesde", "primeiraVez");
        assertThat(corpo.path("resultado").asText()).isEqualTo("AGUARDANDO");
        assertThat(corpo.path("atendimentoId").asText()).isEqualTo(atendimento.toString());
        assertThat(Instant.parse(corpo.path("aguardandoDesde").asText())).isEqualTo(entrouEm(atendimento));
        assertThat(corpo.path("primeiraVez").asBoolean()).isTrue();

        assertThat(segunda.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        assertThat(json.readTree(segunda.getBody()).path("primeiraVez").asBoolean()).isFalse();
        assertThat(json.readTree(segunda.getBody()).path("aguardandoDesde")).isEqualTo(corpo.path("aguardandoDesde"));

        assertThat(retry.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        assertThat(retry.getBody()).isEqualTo(primeira.getBody());
        assertThat(linhasNaFila()).isEqualTo(1);
        assertThat(dono(atendimento)).isNull();
        assertThat(saida.getAll().lines().filter(l -> l.contains(MARCADOR + " entrou atendimentoId=" + atendimento)))
                .hasSize(1);
        assertThat(saida.getAll().lines().filter(l -> l.contains(MARCADOR))).noneMatch(l -> l.contains(PREFIXO));
    }

    @Test
    @DisplayName("o 409 da chave desligada nao fica gravado: a mesma Idempotency-Key executa de novo quando ligar")
    void recusaNaoFicaGravadaNaChave() {
        atendente("A", "OFFLINE", null);
        UUID atendimento = atendimentoNaIa("409-nao-grava");
        assertThat(aguardar(atendimento, "mesma").getStatusCode()).isEqualTo(HttpStatus.CONFLICT);

        ligarFila(true);

        assertThat(aguardar(atendimento, "mesma").getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
    }

    @Test
    @DisplayName("alguem ficou online entre o 409 e a chamada: transfere na hora e responde TRANSFERIDO, sem entrar na fila")
    void ligadaComAlguemOnlineTransfereNaHora() throws Exception {
        ligarFila(true);
        UUID atendente = atendente("A", "ONLINE", null);
        UUID atendimento = atendimentoNaIa("na-hora");

        ResponseEntity<String> resposta = aguardar(atendimento, "na-hora-1");
        ResponseEntity<String> retry = aguardar(atendimento, "na-hora-1");

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(semCamposDeDistribuicao(resposta.getBody())).isEqualTo(json.readTree("""
                {"resultado":"TRANSFERIDO","atendimentoId":"%s","atendenteId":"%s","status":"EM_ATENDIMENTO"}
                """.formatted(atendimento, atendente)));
        assertThat(retry.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(retry.getBody()).isEqualTo(resposta.getBody());
        assertThat(dono(atendimento)).isEqualTo(atendente);
        assertThat(linhasNaFila()).isZero();
    }

    @Test
    @DisplayName("quem ja esperava e achou destino na chamada sai como DISTRIBUIDO, nao como ATENDIMENTO_MUDOU")
    void jaNaFilaQueAchaDestinoSaiComoDistribuido() {
        ligarFila(true);
        UUID atendente = atendente("A", "OFFLINE", null);
        UUID atendimento = enfileirar("ja-esperava", null);
        presenca(atendente, "ONLINE");

        ResponseEntity<String> resposta = aguardar(atendimento, "ja-esperava-2");

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(motivoDeSaida(atendimento)).isEqualTo("DISTRIBUIDO");
        assertThat(destino(atendimento)).isEqualTo(atendente);
        assertThat(dono(atendimento)).isEqualTo(atendente);
    }

    @Test
    @DisplayName("so atendente fora do rodizio online: a fila nao transfere para ele, o atendimento espera")
    void foraDoRodizioNaoRecebePeloEndpoint() throws Exception {
        ligarFila(true);
        atendente("A", "ONLINE", null);
        jdbc.update("UPDATE disponibilidade_atendente_ia SET disponivel_para_ia = FALSE");
        UUID atendimento = atendimentoNaIa("fora-do-rodizio");

        ResponseEntity<String> resposta = aguardar(atendimento, "fora-1");

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.ACCEPTED);
        assertThat(json.readTree(resposta.getBody()).path("primeiraVez").asBoolean()).isTrue();
        assertThat(linhasNaFila()).isEqualTo(1);
        assertThat(dono(atendimento)).isNull();
    }

    @Test
    @DisplayName("atendimento com atendente, finalizado ou inexistente: 409 ATENDIMENTO_NAO_AGUARDA ou 404, e nada entra na fila")
    void naoAguardaQuemNaoEstaNaIa() throws Exception {
        ligarFila(true);
        UUID dono = atendente("DONO", "OFFLINE", null);
        UUID finalizado = atendimento("finalizado", "FINALIZADO", null);
        UUID comDono = atendimento("com-dono", "EM_ATENDIMENTO", dono);

        ResponseEntity<String> finalizadoResposta = aguardar(finalizado, "f-1");
        ResponseEntity<String> comDonoResposta = aguardar(comDono, "d-1");
        ResponseEntity<String> inexistente = aguardar(UUID.randomUUID(), "i-1");

        assertThat(finalizadoResposta.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(json.readTree(finalizadoResposta.getBody()).path("motivo").asText())
                .isEqualTo("ATENDIMENTO_NAO_AGUARDA");
        assertThat(comDonoResposta.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(json.readTree(comDonoResposta.getBody()).path("motivo").asText())
                .isEqualTo("ATENDIMENTO_NAO_AGUARDA");
        assertThat(inexistente.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(linhasNaFila()).isZero();
        assertThat(dono(comDono)).isEqualTo(dono);
    }

    @Test
    @DisplayName("setor invalido: recusado como no transferir-proximo-humano (422 com o mesmo motivo), nada gravado")
    void setorInvalidoERecusadoComoNoProximoHumano() throws Exception {
        ligarFila(true);
        ligarSetores(true);
        atendente("A", "OFFLINE", null);
        UUID atendimento = atendimentoNaIa("setor-invalido");
        Map<String, Object> corpo = Map.of("setorId", UUID.randomUUID());

        ResponseEntity<String> proximoHumano = proximoHumano(atendimento, "si-1", corpo);
        ResponseEntity<String> aguardar = aguardar(atendimento, "si-2", corpo);

        assertThat(proximoHumano.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(aguardar.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(json.readTree(aguardar.getBody()).path("motivo").asText())
                .isEqualTo(json.readTree(proximoHumano.getBody()).path("motivo").asText())
                .isEqualTo("SETOR_INEXISTENTE");
        assertThat(linhasNaFila()).isZero();
    }

    @Test
    @DisplayName("setor valido sem ninguem online: o item guarda o setor pedido")
    void setorValidoFicaGuardadoNoItem() {
        ligarFila(true);
        ligarSetores(true);
        UUID vendas = setor("Vendas");
        atendente("VENDEDOR", "OFFLINE", vendas);

        UUID atendimento = enfileirar("setor-valido", vendas);

        assertThat(jdbc.queryForObject("SELECT setor_id FROM fila_aguardando_humano WHERE atendimento_id = ?",
                UUID.class, atendimento)).isEqualTo(vendas);
    }

    // --- a rodada ------------------------------------------------------------------------------------------------

    @Test
    @DisplayName("ninguem online nao muda nada; quando alguem fica ONLINE recebe, do mais antigo ao mais novo")
    void rodadaEntregaEmOrdemDeChegada(CapturedOutput saida) {
        ligarFila(true);
        UUID atendente = atendente("A", "OFFLINE", null);
        UUID novo = enfileirar("novo", null);
        UUID antigo = enfileirar("antigo", null);
        entrouHa(novo, 5);
        entrouHa(antigo, 50);

        agendador.distribuirPendentes();

        assertThat(motivoDeSaida(antigo)).isNull();
        assertThat(dono(antigo)).isNull();
        assertThat(saida.getAll()).contains(MARCADOR + " rodada sem destino atendimentoId=" + antigo);

        presenca(atendente, "ONLINE");
        agendador.distribuirPendentes();

        assertThat(dono(antigo)).isEqualTo(atendente);
        assertThat(dono(novo)).isEqualTo(atendente);
        assertThat(motivoDeSaida(antigo)).isEqualTo("DISTRIBUIDO");
        assertThat(destino(antigo)).isEqualTo(atendente);
        assertThat(saiuEm(antigo)).isBefore(saiuEm(novo));
        assertThat(status(antigo)).isEqualTo("EM_ATENDIMENTO");
        assertThat(transferenciasNaTimeline(antigo)).isEqualTo(1);
        assertThat(saida.getAll())
                .containsPattern("\\[FILA_AGUARDANDO_ATENDENTE\\] distribuido atendimentoId=" + antigo + " atendenteId="
                        + atendente + " setorId=null esperaSegundos=\\d+");
    }

    @Test
    @DisplayName("tres na fila e dois online, menor carga: todos vao para quem esta menos carregado")
    void menorCargaERecalculadaAcadaItem() {
        ligarFila(true);
        UUID carregado = atendente("CARREGADO", "OFFLINE", null);
        UUID livre = atendente("LIVRE", "OFFLINE", null);
        abertos("carga", carregado, 3);
        List<UUID> espera = tresNaFila();

        presenca(carregado, "ONLINE");
        presenca(livre, "ONLINE");
        agendador.distribuirPendentes();

        assertThat(espera.stream().map(this::dono)).containsExactly(livre, livre, livre);
    }

    @Test
    @DisplayName("tres na fila e dois online, sequencial: alterna a cada item, sem olhar a carga")
    void sequencialAlternaAcadaItem() {
        ligarFila(true);
        configurar(CHAVE_SEQUENCIAL, true);
        UUID carregado = atendente("CARREGADO", "OFFLINE", null);
        UUID nunca = atendente("NUNCA", "OFFLINE", null);
        abertos("carga", carregado, 3);
        List<UUID> espera = tresNaFila();

        presenca(carregado, "ONLINE");
        presenca(nunca, "ONLINE");
        agendador.distribuirPendentes();

        assertThat(espera.stream().map(this::dono)).containsExactly(nunca, carregado, nunca);
    }

    @Test
    @DisplayName("finalizado ou assumido enquanto esperava sai como ATENDIMENTO_MUDOU, sem transferencia")
    void mudouEnquantoEsperava(CapturedOutput saida) {
        ligarFila(true);
        UUID atendente = atendente("A", "OFFLINE", null);
        UUID colega = atendente("COLEGA", "OFFLINE", null);
        UUID finalizado = enfileirar("finalizado", null);
        UUID assumido = enfileirar("assumido", null);
        jdbc.update("UPDATE atendimento SET status = 'FINALIZADO', finalizado_em = now() WHERE id = ?", finalizado);
        jdbc.update("UPDATE atendimento SET status = 'EM_ATENDIMENTO', atendente_id = ? WHERE id = ?", colega, assumido);

        presenca(atendente, "ONLINE");
        agendador.distribuirPendentes();

        assertThat(motivoDeSaida(finalizado)).isEqualTo("ATENDIMENTO_MUDOU");
        assertThat(motivoDeSaida(assumido)).isEqualTo("ATENDIMENTO_MUDOU");
        assertThat(destino(finalizado)).isNull();
        assertThat(dono(finalizado)).isNull();
        assertThat(dono(assumido)).isEqualTo(colega);
        assertThat(transferenciasNaTimeline(finalizado) + transferenciasNaTimeline(assumido)).isZero();
        assertThat(saida.getAll()).contains(MARCADOR + " saiu motivo=ATENDIMENTO_MUDOU atendimentoId=" + finalizado);
    }

    @Test
    @DisplayName("setor sem ninguem online nao trava os itens de outro setor, e a fila dele continua")
    void setorSemDestinoNaoBloqueiaOutro() {
        ligarFila(true);
        ligarSetores(true);
        UUID vendas = setor("Vendas");
        UUID suporte = setor("Suporte");
        UUID vendedor = atendente("VENDEDOR", "OFFLINE", vendas);
        UUID tecnico = atendente("TECNICO", "OFFLINE", suporte);
        UUID vendasUm = enfileirar("vendas-1", vendas);
        UUID vendasDois = enfileirar("vendas-2", vendas);
        UUID suporteUm = enfileirar("suporte-1", suporte);
        entrouHa(vendasUm, 30);
        entrouHa(vendasDois, 20);
        entrouHa(suporteUm, 10);

        presenca(tecnico, "ONLINE");
        agendador.distribuirPendentes();

        assertThat(dono(suporteUm)).isEqualTo(tecnico);
        assertThat(dono(vendasUm)).isNull();
        assertThat(motivoDeSaida(vendasUm)).isNull();
        assertThat(motivoDeSaida(vendasDois)).isNull();

        presenca(vendedor, "ONLINE");
        agendador.distribuirPendentes();

        assertThat(dono(vendasUm)).isEqualTo(vendedor);
        assertThat(dono(vendasDois)).isEqualTo(vendedor);
    }

    @Test
    @DisplayName("setor desativado depois de enfileirar: o item fica esperando e nao trava os outros")
    void setorInvalidoDepoisDeEnfileirarNaoTravaARodada(CapturedOutput saida) {
        ligarFila(true);
        ligarSetores(true);
        UUID vendas = setor("Vendas");
        atendente("VENDEDOR", "OFFLINE", vendas);
        UUID comSetor = enfileirar("setor-desativado", vendas);
        UUID semSetor = enfileirar("sem-setor", null);
        entrouHa(comSetor, 30);
        jdbc.update("UPDATE setor SET ativo = FALSE WHERE id = ?", vendas);
        UUID atendente = atendente("A", "ONLINE", null);

        agendador.distribuirPendentes();

        assertThat(motivoDeSaida(comSetor)).isNull();
        assertThat(dono(semSetor)).isEqualTo(atendente);
        assertThat(saida.getAll()).contains("causa=SETOR_INATIVO");
    }

    @Test
    @DisplayName("o vinculado elegivel recebe antes do rodizio, como no endpoint")
    void vinculadoElegivelRecebeDaFila() {
        ligarFila(true);
        ligarVinculado(true);
        UUID vinculado = atendente("VINCULADO", "OFFLINE", null);
        UUID livre = atendente("LIVRE", "OFFLINE", null);
        abertos("carga", vinculado, 3);
        UUID atendimento = enfileirar("vinculado", null);
        jdbc.update("INSERT INTO lead_atendente_vinculado (lead_id, atendente_id, origem)"
                + " SELECT lead_id, ?, 'TRANSFERENCIA' FROM atendimento WHERE id = ?", vinculado, atendimento);

        presenca(vinculado, "ONLINE");
        presenca(livre, "ONLINE");
        agendador.distribuirPendentes();

        assertThat(dono(atendimento)).isEqualTo(vinculado);
    }

    @Test
    @DisplayName("duas rodadas ao mesmo tempo nao transferem ninguem duas vezes")
    void rodadasConcorrentesNaoDuplicam() throws Exception {
        ligarFila(true);
        UUID um = atendente("UM", "OFFLINE", null);
        UUID dois = atendente("DOIS", "OFFLINE", null);
        List<UUID> espera = new ArrayList<>();
        for (int i = 0; i < 8; i++) {
            espera.add(enfileirar("concorrente-" + i, null));
        }
        presenca(um, "ONLINE");
        presenca(dois, "ONLINE");
        var largada = new CountDownLatch(1);

        try (var executor = Executors.newFixedThreadPool(2)) {
            var rodadas = List.of(1, 2).stream()
                    .map(i -> executor.submit(() -> {
                        largada.await();
                        agendador.distribuirPendentes();
                        return null;
                    }))
                    .toList();
            largada.countDown();
            for (var rodada : rodadas) {
                rodada.get(60, TimeUnit.SECONDS);
            }
        }

        for (UUID atendimento : espera) {
            assertThat(transferenciasNaTimeline(atendimento)).as(atendimento.toString()).isEqualTo(1);
            assertThat(motivoDeSaida(atendimento)).isEqualTo("DISTRIBUIDO");
            assertThat(destino(atendimento)).isEqualTo(dono(atendimento));
        }
        assertThat(linhasNaFila()).isEqualTo(8);
    }

    @Test
    @DisplayName("fim da pausa de gestao nao gera evento: a rodada periodica distribui")
    void fimDaPausaDeGestaoSemEvento() {
        ligarFila(true);
        UUID atendente = atendente("PAUSA", "ONLINE", null);
        jdbc.update("UPDATE usuario SET presenca_gestao = 'PAUSA', presenca_gestao_ate = now() + interval '1 hour'"
                + " WHERE id = ?", atendente);
        UUID atendimento = enfileirar("pausa", null);
        agendador.distribuirPendentes();
        assertThat(dono(atendimento)).isNull();

        jdbc.update("UPDATE usuario SET presenca_gestao_ate = now() - interval '1 second' WHERE id = ?", atendente);
        agendador.distribuirPendentes();

        assertThat(dono(atendimento)).isEqualTo(atendente);
    }

    @Test
    @DisplayName("chave desligada: a rodada nao toca na fila que sobrou")
    void desligadaARodadaNaoFazNada() {
        ligarFila(true);
        UUID atendimento = enfileirar("desligada-depois", null);
        ligarFila(false);
        atendente("A", "ONLINE", null);

        agendador.distribuirPendentes();

        assertThat(dono(atendimento)).isNull();
        assertThat(motivoDeSaida(atendimento)).isNull();
    }

    @Test
    @DisplayName("ficar ONLINE pela aplicacao dispara a rodada sem esperar o relogio")
    void mudancaDePresencaAceleraARodada() {
        ligarFila(true);
        UUID ana = jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, ApoioAutenticacao.EMAIL_ANA);
        jdbc.update("INSERT INTO disponibilidade_atendente_ia (atendente_id, disponivel_para_ia) VALUES (?, TRUE)"
                + " ON CONFLICT (atendente_id) DO UPDATE SET disponivel_para_ia = TRUE", ana);
        jdbc.update("UPDATE disponibilidade_atendente_ia SET disponivel_para_ia = FALSE WHERE atendente_id <> ?", ana);
        UUID atendimento = enfileirar("acelerador", null);
        String token = ApoioAutenticacao.login(http, ApoioAutenticacao.EMAIL_ANA, ApoioAutenticacao.SENHA_ATENDENTE)
                .accessToken();
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(token);

        ResponseEntity<String> presenca = http.exchange("/api/v1/usuarios/me/presenca", HttpMethod.PATCH,
                new HttpEntity<>(Map.of("status", "ONLINE"), cabecalhos), String.class);

        assertThat(presenca.getStatusCode()).isEqualTo(HttpStatus.OK);
        Awaitility.await().atMost(Duration.ofSeconds(10))
                .untilAsserted(() -> assertThat(dono(atendimento)).isEqualTo(ana));
    }

    // --- as listagens --------------------------------------------------------------------------------------------

    @Test
    @DisplayName("inbox: campos so com a chave ligada; o filtro traz apenas quem espera, tambem para o atendente")
    void inboxMarcaEFiltra() throws Exception {
        ligarFila(true);
        UUID esperando = enfileirar("inbox-espera", null);
        UUID soNaIa = atendimentoNaIa("inbox-ia");
        String gestor = ApoioAutenticacao.login(http, ApoioAutenticacao.EMAIL_GESTOR, ApoioAutenticacao.SENHA_GESTOR)
                .accessToken();
        String ana = ApoioAutenticacao.login(http, ApoioAutenticacao.EMAIL_ANA, ApoioAutenticacao.SENHA_ATENDENTE)
                .accessToken();

        JsonNode todos = ler(gestor, "/api/v1/atendimentos/inbox?visao=POTENCIAIS&limite=100");
        assertThat(todos.path("filaAguardandoHumano").asBoolean()).isTrue();
        assertThat(item(todos, esperando).path("aguardandoHumanoDesde").asText())
                .satisfies(valor -> assertThat(Instant.parse(valor)).isEqualTo(entrouEm(esperando)));
        assertThat(item(todos, soNaIa).has("aguardandoHumanoDesde")).isFalse();

        // O filtro vale em qualquer aba que o papel alcance: TODOS e so da gestao; ATIVOS, do atendente.
        for (var pedido : List.of(Map.entry(gestor, "TODOS"), Map.entry(ana, "ATIVOS"))) {
            JsonNode filtrada = ler(pedido.getKey(),
                    "/api/v1/atendimentos/inbox?limite=100&aguardandoHumano=true&visao=" + pedido.getValue());
            assertThat(filtrada.path("itens")).hasSize(1);
            assertThat(filtrada.path("itens").get(0).path("atendimentoId").asText()).isEqualTo(esperando.toString());
        }

        ligarFila(false);
        JsonNode desligada = ler(gestor, "/api/v1/atendimentos/inbox?visao=POTENCIAIS&limite=100&aguardandoHumano=true");
        assertThat(desligada.has("filaAguardandoHumano")).isFalse();
        assertThat(item(desligada, esperando).has("aguardandoHumanoDesde")).isFalse();
        assertThat(item(desligada, soNaIa).isMissingNode()).isFalse();
    }

    @Test
    @DisplayName("inbox filtrada pagina por cursor sem repetir nem perder")
    void filtroPaginaPorCursor() throws Exception {
        ligarFila(true);
        List<UUID> espera = tresNaFila();
        String gestor = ApoioAutenticacao.login(http, ApoioAutenticacao.EMAIL_GESTOR, ApoioAutenticacao.SENHA_GESTOR)
                .accessToken();
        List<String> vistos = new ArrayList<>();
        String cursor = "";
        do {
            JsonNode pagina = ler(gestor, "/api/v1/atendimentos/inbox?visao=TODOS&limite=1&aguardandoHumano=true" + cursor);
            pagina.path("itens").forEach(i -> vistos.add(i.path("atendimentoId").asText()));
            JsonNode proximo = pagina.path("proximoCursor");
            cursor = proximo.isNull() || proximo.isMissingNode() ? null : "&cursor=" + proximo.asText();
        } while (cursor != null && vistos.size() <= espera.size());

        assertThat(vistos).containsExactlyInAnyOrderElementsOf(espera.stream().map(UUID::toString).toList());
    }

    @Test
    @DisplayName("painel operacional: campo e sinal AGUARDANDO_HUMANO")
    void painelOperacionalMarcaEFiltra() throws Exception {
        ligarFila(true);
        UUID esperando = enfileirar("painel-espera", null);
        UUID soNaIa = atendimentoNaIa("painel-ia");
        String gestor = ApoioAutenticacao.login(http, ApoioAutenticacao.EMAIL_GESTOR, ApoioAutenticacao.SENHA_GESTOR)
                .accessToken();
        String base = "/api/v1/atendimentos/painel-operacional/fila?busca=" + PREFIXO + "painel";

        JsonNode todos = ler(gestor, base);
        JsonNode filtrada = ler(gestor, base + "&sinal=AGUARDANDO_HUMANO");

        assertThat(todos.path("filaAguardandoHumano").asBoolean()).isTrue();
        assertThat(todos.path("itens")).hasSize(2);
        assertThat(item(todos, esperando).has("aguardandoHumanoDesde")).isTrue();
        assertThat(item(todos, soNaIa).has("aguardandoHumanoDesde")).isFalse();
        assertThat(filtrada.path("itens")).hasSize(1);
        assertThat(filtrada.path("itens").get(0).path("atendimentoId").asText()).isEqualTo(esperando.toString());

        ligarFila(false);
        JsonNode desligada = ler(gestor, base);
        assertThat(desligada.has("filaAguardandoHumano")).isFalse();
        assertThat(item(desligada, esperando).has("aguardandoHumanoDesde")).isFalse();
    }

    // --- as protecoes da tabela ----------------------------------------------------------------------------------

    @Test
    @DisplayName("um so item ativo por atendimento")
    void naoExisteDoisItensAtivos() {
        UUID atendimento = atendimentoNaIa("unico");
        jdbc.update("INSERT INTO fila_aguardando_humano (atendimento_id) VALUES (?)", atendimento);

        assertThatThrownBy(() -> jdbc.update("INSERT INTO fila_aguardando_humano (atendimento_id) VALUES (?)", atendimento))
                .hasMessageContaining("uq_fila_aguardando_humano_ativa");
    }

    @Test
    @DisplayName("RLS: a role da aplicacao, como atendente, nao escreve na fila; ninguem apaga")
    void atendenteNaoEscreveNaFila() {
        UUID atendimento = atendimentoNaIa("rls");
        UUID ana = jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, ApoioAutenticacao.EMAIL_ANA);
        var chat = new JdbcTemplate(chatDataSource);
        var transacao = new TransactionTemplate(new DataSourceTransactionManager(chatDataSource));

        assertThatThrownBy(() -> transacao.executeWithoutResult(tx -> {
                    assumir(chat, "ATENDENTE", ana);
                    chat.update("INSERT INTO fila_aguardando_humano (atendimento_id) VALUES (?)", atendimento);
                }))
                .isInstanceOf(DataAccessException.class)
                .hasStackTraceContaining("row-level security");
        assertThatThrownBy(() -> transacao.executeWithoutResult(tx -> {
                    assumir(chat, "SERVICO", ana);
                    chat.update("DELETE FROM fila_aguardando_humano");
                }))
                .isInstanceOf(DataAccessException.class)
                .hasStackTraceContaining("permission denied");
    }

    // --- apoio ---------------------------------------------------------------------------------------------------

    private static void assumir(JdbcTemplate chat, String papel, UUID usuario) {
        chat.execute("SET LOCAL ROLE synapse_app");
        chat.execute("SELECT set_config('app.acesso_clientes', 'true', TRUE)");
        chat.queryForObject("SELECT set_config('app.usuario_id', ?, true)", String.class, usuario.toString());
        chat.queryForObject("SELECT set_config('app.papel', ?, true)", String.class, papel);
    }

    private void configurar(String chave, boolean valor) {
        jdbc.update("UPDATE configuracao_automacao SET valor = ? WHERE chave = ?", Boolean.toString(valor), chave);
    }

    private void ligarFila(boolean ligada) {
        configurar(CHAVE, ligada);
        Awaitility.await().atMost(Duration.ofSeconds(10)).until(() -> leitura.habilitada() == ligada);
    }

    private void ligarVinculado(boolean ligado) {
        configurar(CHAVE_VINCULADO, ligado);
        Awaitility.await().atMost(Duration.ofSeconds(10)).until(() -> vinculos.habilitado() == ligado);
    }

    private void ligarSetores(boolean ligado) {
        jdbc.update("UPDATE feature_flag SET habilitado = ? WHERE chave = 'setores'", ligado);
        Awaitility.await().atMost(Duration.ofSeconds(10))
                .until(() -> flags.flagsHabilitadas().contains("setores") == ligado);
    }

    private UUID setor(String nome) {
        return jdbc.queryForObject("INSERT INTO setor (nome, recebe_da_triagem) VALUES (?, TRUE) RETURNING id",
                UUID.class, PREFIXO + nome);
    }

    private UUID atendente(String marcador, String presenca, UUID setorId) {
        UUID id = UUID.randomUUID();
        String senha = jdbc.queryForObject("SELECT senha_hash FROM usuario WHERE papel = 'GESTOR' LIMIT 1", String.class);
        jdbc.update("INSERT INTO usuario (id,nome,email,senha_hash,papel,status_presenca,ativo)"
                        + " VALUES (?,?,?,?,'ATENDENTE',CAST(? AS status_presenca),TRUE)",
                id, PREFIXO + marcador, id + "@e238.invalid", senha, presenca);
        jdbc.update("INSERT INTO disponibilidade_atendente_ia (atendente_id,disponivel_para_ia) VALUES (?,TRUE)", id);
        if (setorId != null) {
            jdbc.update("INSERT INTO usuario_setor (usuario_id, setor_id) VALUES (?, ?)", id, setorId);
        }
        return id;
    }

    private void presenca(UUID usuario, String presenca) {
        jdbc.update("UPDATE usuario SET status_presenca = CAST(? AS status_presenca) WHERE id = ?", presenca, usuario);
    }

    private UUID atendimentoNaIa(String marcador) {
        return atendimento(marcador, "EM_IA", null);
    }

    private UUID atendimento(String marcador, String status, UUID atendente) {
        UUID lead = UUID.randomUUID();
        jdbc.update("INSERT INTO lead (id,nome,telefone,atendente_responsavel_id,status_basico,ultima_interacao_em,"
                        + "ultima_mensagem_do_lead_em) VALUES (?,?,?,?::uuid,?::status_basico_lead,now(),now())",
                lead, PREFIXO + marcador, "55619238" + String.format("%05d", sequencia.incrementAndGet()),
                atendente, "EM_IA".equals(status) ? "IA" : status);
        UUID atendimento = UUID.randomUUID();
        jdbc.update("INSERT INTO atendimento (id,lead_id,atendente_id,status,iniciado_em,finalizado_em)"
                        + " VALUES (?,?,?::uuid,?::status_atendimento,now(),"
                        + " CASE WHEN ? = 'FINALIZADO' THEN now() END)",
                atendimento, lead, atendente, status, status);
        return atendimento;
    }

    private void abertos(String marcador, UUID atendente, int quantos) {
        for (int i = 0; i < quantos; i++) {
            UUID aberto = atendimento(marcador + "-" + i, "EM_ATENDIMENTO", atendente);
            jdbc.update("UPDATE atendimento SET iniciado_em = now() - interval '1 day' WHERE id = ?", aberto);
        }
    }

    /** Pelo endpoint novo, como a Automacao faz depois do 409: quem esta online sai por um instante da frente. */
    private UUID enfileirar(String marcador, UUID setorId) {
        UUID atendimento = atendimentoNaIa(marcador);
        List<UUID> online = jdbc.queryForList("SELECT id FROM usuario WHERE status_presenca = 'ONLINE'"
                + " AND (presenca_gestao_ate IS NULL OR presenca_gestao_ate <= now())", UUID.class);
        online.forEach(u -> presenca(u, "OFFLINE"));
        ResponseEntity<String> resposta = aguardar(
                atendimento, "enfileirar-" + atendimento, setorId == null ? null : Map.of("setorId", setorId));
        online.forEach(u -> presenca(u, "ONLINE"));
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.ACCEPTED);
        return atendimento;
    }

    private List<UUID> tresNaFila() {
        List<UUID> espera = List.of(
                enfileirar("tres-1", null), enfileirar("tres-2", null), enfileirar("tres-3", null));
        entrouHa(espera.get(0), 30);
        entrouHa(espera.get(1), 20);
        entrouHa(espera.get(2), 10);
        return espera;
    }

    private void entrouHa(UUID atendimento, int minutos) {
        jdbc.update("UPDATE fila_aguardando_humano SET entrou_em = ? WHERE atendimento_id = ?",
                Timestamp.from(Instant.now().minus(minutos, ChronoUnit.MINUTES)), atendimento);
    }

    private int reservasDeIdempotencia(UUID atendimento) {
        return jdbc.queryForObject(
                "SELECT count(*) FROM comando_automacao_idempotencia WHERE atendimento_id = ?", Integer.class, atendimento);
    }

    private int linhasNaFila() {
        return jdbc.queryForObject("SELECT count(*) FROM fila_aguardando_humano", Integer.class);
    }

    private Instant entrouEm(UUID atendimento) {
        return jdbc.queryForObject("SELECT entrou_em FROM fila_aguardando_humano WHERE atendimento_id = ?",
                Timestamp.class, atendimento).toInstant();
    }

    private Instant saiuEm(UUID atendimento) {
        return jdbc.queryForObject("SELECT saiu_em FROM fila_aguardando_humano WHERE atendimento_id = ?",
                Timestamp.class, atendimento).toInstant();
    }

    private String motivoDeSaida(UUID atendimento) {
        return jdbc.queryForObject("SELECT motivo_saida FROM fila_aguardando_humano WHERE atendimento_id = ?",
                String.class, atendimento);
    }

    private UUID destino(UUID atendimento) {
        return jdbc.queryForObject("SELECT atendente_destino_id FROM fila_aguardando_humano WHERE atendimento_id = ?",
                UUID.class, atendimento);
    }

    private UUID dono(UUID atendimento) {
        return jdbc.queryForObject("SELECT atendente_id FROM atendimento WHERE id = ?", UUID.class, atendimento);
    }

    private String status(UUID atendimento) {
        return jdbc.queryForObject("SELECT status::text FROM atendimento WHERE id = ?", String.class, atendimento);
    }

    private int transferenciasNaTimeline(UUID atendimento) {
        return jdbc.queryForObject("SELECT count(*) FROM evento_timeline WHERE tipo = 'ATENDIMENTO_TRANSFERIDO'"
                        + " AND lead_id = (SELECT lead_id FROM atendimento WHERE id = ?)",
                Integer.class, atendimento);
    }

    private ResponseEntity<String> proximoHumano(UUID atendimento, String chave) {
        return proximoHumano(atendimento, chave, null);
    }

    private ResponseEntity<String> proximoHumano(UUID atendimento, String chave, Object corpo) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", TOKEN);
        cabecalhos.set("Idempotency-Key", chave);
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange("/internal/v1/atendimentos/" + atendimento + "/transferir-proximo-humano",
                HttpMethod.POST, new HttpEntity<>(corpo, cabecalhos), String.class);
    }

    private ResponseEntity<String> aguardar(UUID atendimento, String chave) {
        return aguardar(atendimento, chave, null);
    }

    private ResponseEntity<String> aguardar(UUID atendimento, String chave, Object corpo) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", TOKEN);
        cabecalhos.set("Idempotency-Key", chave);
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange("/internal/v1/atendimentos/" + atendimento + "/aguardar-atendente",
                HttpMethod.POST, new HttpEntity<>(corpo, cabecalhos), String.class);
    }

    private ResponseEntity<String> getInterno(String url) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", TOKEN);
        return http.exchange(url, HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);
    }

    private JsonNode ler(String token, String url) throws IOException {
        ResponseEntity<String> resposta = ApoioAutenticacao.comToken(http, token, HttpMethod.GET, url, String.class);
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(HttpStatus.OK);
        return json.readTree(resposta.getBody());
    }

    private JsonNode item(JsonNode pagina, UUID atendimento) {
        for (JsonNode item : pagina.path("itens")) {
            if (atendimento.toString().equals(item.path("atendimentoId").asText())) {
                return item;
            }
        }
        return json.missingNode();
    }
    /**
     * A resposta sem os campos aditivos do E242, conferindo antes o valor deles: sem ferias cadastradas os dois avisos
     * sao sempre falsos e o expediente sempre vem.
     */
    private JsonNode semCamposDeDistribuicao(String corpo) throws Exception {
        var resposta = (com.fasterxml.jackson.databind.node.ObjectNode) json.readTree(corpo);
        assertThat(resposta.path("dentroDoExpediente").isBoolean()).isTrue();
        assertThat(resposta.path("redirecionadoPorFerias").asText()).isEqualTo("false");
        assertThat(resposta.path("destinoEmFerias").asText()).isEqualTo("false");
        assertThat(resposta.has("destinoOriginalId")).isFalse();
        return resposta.remove(java.util.List.of("dentroDoExpediente", "redirecionadoPorFerias", "destinoEmFerias"));
    }
}
