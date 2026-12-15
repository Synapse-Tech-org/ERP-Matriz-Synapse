package com.synapse.crm.app.automacao;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ADMINISTRADOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ANA;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_SUBGESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ADMINISTRADOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ATENDENTE;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_SUBGESTOR;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.Map;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Nested;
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
import org.springframework.test.context.TestPropertySource;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;

/**
 * O contrato {@code /internal/v1} e a configuracao da automacao (E07 §6).
 *
 * <p>Redis real via Testcontainers (nao o fallback de "sem cache"): sem isso, o teste de "reflete sem
 * redeploy" passaria mesmo se a invalidacao do cache estivesse quebrada — a leitura simplesmente cairia
 * direto no banco, e o bug que o teste existe para pegar ficaria invisivel.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@TestPropertySource(properties = "synapse.seguranca.token-interno=segredo-de-teste-do-internal-v1")
class ContratoAutomacaoIT extends PostgresIT {

    private static final String TOKEN_VALIDO = "segredo-de-teste-do-internal-v1";
    private static final String CHAVE_TESTE = "e07-teste-numerico";

    @Autowired
    private TestRestTemplate http;

    @Autowired
    private JdbcTemplate jdbc;

    @BeforeEach
    void prepararParametroDeTeste() {
        jdbc.update("DELETE FROM configuracao_automacao WHERE chave = ?", CHAVE_TESTE);
        jdbc.update(
                """
                INSERT INTO configuracao_automacao (chave, valor, unidade, tipo, valor_min, valor_max, descricao)
                VALUES (?, '10', 'minutos', 'INT', 1, 100, 'parametro de teste da E07')
                """,
                CHAVE_TESTE);
    }

    @Nested
    @DisplayName("autenticacao de /internal/v1")
    class Autenticacao {

        @Test
        @DisplayName("sem token, /internal/v1 devolve 401")
        void semToken_devolve401() {
            ResponseEntity<String> resposta =
                    http.exchange("/internal/v1/automation-config", HttpMethod.GET, semCabecalhos(), String.class);

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        }

        @Test
        @DisplayName("com token invalido, /internal/v1 devolve 401")
        void tokenInvalido_devolve401() {
            ResponseEntity<String> resposta = comToken("token-forjado", "/internal/v1/automation-config");

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        }

        /**
         * O ponto central do E07 §1: nenhum usuario autenticou, so o token estatico — e mesmo assim a
         * leitura funciona. E a prova de que "contexto de servico" nao e so um comentario no codigo.
         */
        @Test
        @DisplayName("com token valido, a Automacao le configuracao sem usuario autenticado")
        void tokenValido_leSemUsuarioAutenticado() {
            ResponseEntity<String> resposta = comToken(TOKEN_VALIDO, "/internal/v1/automation-config");

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(resposta.getBody()).contains(CHAVE_TESTE);
        }
    }

    @Nested
    @DisplayName("configuracao de automacao")
    class Configuracao {

        @Test
        void mensagensSistematicas_expoemPadroesComoTextoNoContratoInterno() throws Exception {
            var resposta = comToken(TOKEN_VALIDO, "/internal/v1/automation-config");
            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
            var parametros = new ObjectMapper()
                    .readTree(resposta.getBody()).path("parametros");
            var esperados = Map.of(
                    "fidelizacao.excluir_finalizados", "true",
                    "sistematicas.somente_horario_comercial", "false",
                    "sistematicas.expediente", "[]",
                    "sistematicas.meta.template_nome", "",
                    "sistematicas.meta.template_idioma", "",
                    "sistematicas.meta.parametro_texto", "");
            var encontrados = new HashMap<String, String>();
            for (var parametro : parametros) {
                String chave = parametro.path("chave").asText();
                if (esperados.containsKey(chave)) {
                    assertThat(parametro.path("valor").isTextual()).isTrue();
                    encontrados.put(chave, parametro.path("valor").textValue());
                }
            }
            assertThat(encontrados).containsExactlyInAnyOrderEntriesOf(esperados);
        }

        @Test
        @DisplayName("alterar um parametro reflete em /internal/v1 sem redeploy")
        void alterarParametro_refleteSemRedeploy() {
            // Primeira leitura povoa o cache com o valor antigo.
            ResponseEntity<String> antes = comToken(TOKEN_VALIDO, "/internal/v1/automation-config/" + CHAVE_TESTE);
            assertThat(antes.getBody()).contains("\"valor\":\"10\"");

            atualizarComoGestor(CHAVE_TESTE, "42");

            ResponseEntity<String> depois = comToken(TOKEN_VALIDO, "/internal/v1/automation-config/" + CHAVE_TESTE);
            assertThat(depois.getBody()).contains("\"valor\":\"42\"");
        }

        @Test
        @DisplayName("valor fora da faixa e rejeitado com mensagem clara")
        void valorForaDaFaixa_rejeitadoComMensagemClara() {
            ResponseEntity<String> resposta = putComoGestor(CHAVE_TESTE, "999");

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
            assertThat(resposta.getBody()).contains("nao pode ser maior que");
        }

        @Test
        void mensagensDaFilaDeEspera_saoAceitasEEntreguesAAutomacao() throws Exception {
            var mapper = new ObjectMapper();
            try {
                atualizarComoGestor("automacao.mensagens_sistema", """
                        [{"chave":"TRANSFERENCIA_INDISPONIVEL","texto":"Ainda não consegui.","ativo":true},
                         {"chave":"TRANSFERENCIA_AGUARDANDO_ATENDENTE","texto":"{{nome}}, você está na fila.","ativo":true},
                         {"chave":"TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE","texto":"Voltamos amanhã.","ativo":true}]
                        """);

                var resposta = comToken(TOKEN_VALIDO, "/internal/v1/mensagens-sistema");

                assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
                assertThat(mapper.readTree(resposta.getBody()).findValuesAsText("chave")).containsExactly(
                        "TRANSFERENCIA_INDISPONIVEL",
                        "TRANSFERENCIA_AGUARDANDO_ATENDENTE",
                        "TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE");
            } finally {
                atualizarComoGestor("automacao.mensagens_sistema", "[]");
            }
        }

        @Test
        void conteudoDoAgente_requerTokenEFiltraItensInativos() throws Exception {
            String faq = "/internal/v1/faq/ativas";
            String mensagens = "/internal/v1/mensagens-sistema";
            for (String rota : new String[] {faq, mensagens}) {
                assertThat(http.exchange(rota, HttpMethod.GET, semCabecalhos(), String.class).getStatusCode())
                        .isEqualTo(HttpStatus.UNAUTHORIZED);
                assertThat(comToken("token-forjado", rota).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
            }

            var mapper = new ObjectMapper();
            try {
                atualizarComoGestor("ia.faq", "[]");
                atualizarComoGestor("automacao.mensagens_sistema", "[]");
                assertThat(mapper.readTree(comToken(TOKEN_VALIDO, faq).getBody())).isEmpty();
                assertThat(mapper.readTree(comToken(TOKEN_VALIDO, mensagens).getBody())).isEmpty();

                atualizarComoGestor("ia.faq", """
                        [{"pergunta":"Qual o horário?","resposta":"Segunda a sexta.","ativo":true},
                         {"pergunta":"Oculta","resposta":"Resposta antiga.","ativo":false}]
                        """);
                atualizarComoGestor("automacao.mensagens_sistema", """
                        [{"chave":"BOAS_VINDAS","texto":"Olá, {{nome}}!","ativo":true},
                         {"chave":"FERIADO","texto":"Estamos fechados.","ativo":false}]
                        """);

                var faqResposta = comToken(TOKEN_VALIDO, faq);
                var mensagensResposta = comToken(TOKEN_VALIDO, mensagens);
                assertThat(faqResposta.getStatusCode()).isEqualTo(HttpStatus.OK);
                assertThat(mensagensResposta.getStatusCode()).isEqualTo(HttpStatus.OK);
                var faqEsperada = mapper.readTree("""
                        [{"pergunta":"Qual o horário?","resposta":"Segunda a sexta."}]
                        """);
                var mensagensEsperadas = mapper.readTree("""
                        [{"chave":"BOAS_VINDAS","texto":"Olá, {{nome}}!"}]
                        """);
                assertThat(mapper.readTree(faqResposta.getBody())).isEqualTo(faqEsperada);
                assertThat(mapper.readTree(mensagensResposta.getBody())).isEqualTo(mensagensEsperadas);

                assertThat(putComoGestor("ia.faq", "[{}]").getStatusCode())
                        .isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
                assertThat(mapper.readTree(comToken(TOKEN_VALIDO, faq).getBody())).isEqualTo(faqEsperada);
            } finally {
                atualizarComoGestor("ia.faq", "[]");
                atualizarComoGestor("automacao.mensagens_sistema", "[]");
            }
        }

        @Test
        void saudacaoIaNasceDesligadaEAutomacaoVeMudancaDaGestao() throws Exception {
            String chave = "ia.saudacao.habilitada";
            String rota = "/internal/v1/automation-config/" + chave;
            var mapper = new ObjectMapper();
            var inicial = comToken(TOKEN_VALIDO, rota);
            assertThat(inicial.getStatusCode()).isEqualTo(HttpStatus.OK);
            var parametro = mapper.readTree(inicial.getBody());
            assertThat(parametro.path("chave").asText()).isEqualTo(chave);
            assertThat(parametro.path("tipo").asText()).isEqualTo("BOOLEAN");
            assertThat(parametro.path("valor").textValue()).isEqualTo("false");

            try {
                atualizarComoGestor(chave, "true");
                var atualizado = comToken(TOKEN_VALIDO, rota);
                assertThat(atualizado.getStatusCode()).isEqualTo(HttpStatus.OK);
                assertThat(mapper.readTree(atualizado.getBody()).path("valor").textValue()).isEqualTo("true");
                assertThat(putComoGestor(chave, "sim").getStatusCode())
                        .isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
            } finally {
                atualizarComoGestor(chave, "false");
            }
        }

        @Test
        void distribuicaoDaIaExpoeSetorEForaDoExpedienteComDefaultsDesligados() throws Exception {
            var resposta = comToken(TOKEN_VALIDO, "/internal/v1/automation-config");
            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
            var parametros = new ObjectMapper().readTree(resposta.getBody()).path("parametros");
            var encontrados = new HashMap<String, String>();
            for (var parametro : parametros) {
                String chave = parametro.path("chave").asText();
                if (chave.equals("ia.distribuicao.por_setor") || chave.equals("ia.distribuicao.fora_expediente")) {
                    assertThat(parametro.path("valor").isTextual()).isTrue();
                    encontrados.put(chave, parametro.path("tipo").asText() + ":" + parametro.path("valor").textValue());
                }
            }
            assertThat(encontrados).containsExactlyInAnyOrderEntriesOf(Map.of(
                    "ia.distribuicao.por_setor", "BOOLEAN:false",
                    "ia.distribuicao.fora_expediente", "TEXT:{\"ativa\":false}"));
        }

        @Test
        @DisplayName("E250: lista e perfil da IA nascem com os padroes, e as ferias ficam sempre ligadas")
        void listaEPerfilDaIaNascemComOsPadroes() throws Exception {
            var parametros = new ObjectMapper()
                    .readTree(comToken(TOKEN_VALIDO, "/internal/v1/automation-config").getBody())
                    .path("parametros");
            var encontrados = new HashMap<String, String>();
            for (var parametro : parametros) {
                String chave = parametro.path("chave").asText();
                if (chave.startsWith("ia.perfil.")
                        || chave.startsWith("ia.distribuicao.lista.")
                        || chave.equals("ia.distribuicao.ferias_substituicao")) {
                    encontrados.put(chave, parametro.path("tipo").asText() + ":" + parametro.path("valor").textValue());
                }
            }
            assertThat(encontrados).containsExactlyInAnyOrderEntriesOf(Map.of(
                    "ia.distribuicao.lista.so_disponiveis", "BOOLEAN:true",
                    "ia.distribuicao.lista.atendente_indisponivel", "TEXT:ESCOLHA",
                    "ia.distribuicao.ferias_substituicao", "BOOLEAN:true",
                    "ia.perfil.nome", "TEXT:",
                    "ia.perfil.instrucoes", "TEXT:",
                    "ia.perfil.tom", "TEXT:",
                    "ia.perfil.tamanho", "TEXT:"));
        }

        @Test
        @DisplayName("E250: a gestao grava as opcoes da lista e o perfil; valor invalido volta 422 e nada muda")
        void gravaOpcoesDaListaEPerfilERecusaInvalidos() throws Exception {
            var mapper = new ObjectMapper();
            String rota = "/internal/v1/automation-config/";
            try {
                atualizarComoGestor("ia.distribuicao.lista.so_disponiveis", "false");
                atualizarComoGestor("ia.distribuicao.lista.atendente_indisponivel", "OBRIGATORIO");
                atualizarComoGestor("ia.perfil.nome", "Bia");
                atualizarComoGestor("ia.perfil.tom", "Próximo");
                atualizarComoGestor("ia.perfil.tamanho", "Médias");
                atualizarComoGestor("ia.perfil.instrucoes", "x".repeat(4000));

                assertThat(mapper.readTree(comToken(TOKEN_VALIDO, rota + "ia.perfil.tom").getBody())
                                .path("valor").textValue())
                        .isEqualTo("Próximo");
                assertThat(mapper.readTree(comToken(TOKEN_VALIDO, rota + "ia.distribuicao.lista.atendente_indisponivel")
                                        .getBody())
                                .path("valor").textValue())
                        .isEqualTo("OBRIGATORIO");

                for (String[] invalido : new String[][] {
                    {"ia.distribuicao.lista.atendente_indisponivel", "TALVEZ"},
                    {"ia.distribuicao.lista.atendente_indisponivel", ""},
                    {"ia.perfil.nome", "n".repeat(101)},
                    {"ia.perfil.instrucoes", "x".repeat(4001)},
                    {"ia.perfil.tom", "Animado"},
                    {"ia.perfil.tamanho", "Gigantes"},
                }) {
                    assertThat(putComoGestor(invalido[0], invalido[1]).getStatusCode())
                            .as(invalido[0] + "=" + invalido[1].length())
                            .isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
                }
                assertThat(mapper.readTree(comToken(TOKEN_VALIDO, rota + "ia.perfil.tom").getBody())
                                .path("valor").textValue())
                        .isEqualTo("Próximo");

                // Fora do perfil, valor em branco continua recusado.
                assertThat(putComoGestor("sistematicas.meta.template_nome", "").getStatusCode())
                        .isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);

                // Vazio volta a deixar a automacao usar o valor do proprio painel.
                atualizarComoGestor("ia.perfil.tom", "");
                atualizarComoGestor("ia.perfil.tamanho", "");
                atualizarComoGestor("ia.perfil.nome", "");
            } finally {
                atualizarComoGestor("ia.distribuicao.lista.so_disponiveis", "true");
                atualizarComoGestor("ia.distribuicao.lista.atendente_indisponivel", "ESCOLHA");
                atualizarComoGestor("ia.perfil.nome", "");
                atualizarComoGestor("ia.perfil.instrucoes", "");
                atualizarComoGestor("ia.perfil.tom", "");
                atualizarComoGestor("ia.perfil.tamanho", "");
            }
        }

        @Test
        @DisplayName("E250: a mensagem ATENDENTE_ESCOLHIDO_INDISPONIVEL e aceita e entregue a automacao")
        void mensagemDoAtendenteEscolhidoIndisponivelEEntregue() throws Exception {
            var mapper = new ObjectMapper();
            try {
                atualizarComoGestor("automacao.mensagens_sistema", """
                        [{"chave":"ATENDENTE_ESCOLHIDO_INDISPONIVEL","texto":"{{nome}} nao esta online agora.","ativo":true}]
                        """);

                var resposta = comToken(TOKEN_VALIDO, "/internal/v1/mensagens-sistema");

                assertThat(mapper.readTree(resposta.getBody()).findValuesAsText("chave"))
                        .containsExactly("ATENDENTE_ESCOLHIDO_INDISPONIVEL");
            } finally {
                atualizarComoGestor("automacao.mensagens_sistema", "[]");
            }
        }

        private void atualizarComoGestor(String chave, String novoValor) {
            ResponseEntity<String> resposta = putComoGestor(chave, novoValor);
            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        }

        private ResponseEntity<String> putComoGestor(String chave, String novoValor) {
            HttpHeaders cabecalhos = new HttpHeaders();
            cabecalhos.setBearerAuth(ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken());
            cabecalhos.setContentType(MediaType.APPLICATION_JSON);
            return http.exchange(
                    "/api/v1/automacao/config/" + chave,
                    HttpMethod.PUT,
                    new HttpEntity<>(java.util.Map.of("valor", novoValor), cabecalhos),
                    String.class);
        }
    }

    @Nested
    @DisplayName("painel administrativo (GET /api/v1/automacao/config)")
    class PainelAdmin {

        @Test
        @DisplayName("sem token, devolve 401")
        void semToken_devolve401() {
            ResponseEntity<String> resposta = http.exchange(
                    "/api/v1/automacao/config", HttpMethod.GET, semCabecalhos(), String.class);

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        }

        @Test
        @DisplayName("atendente nao pode ler — 403, o mesmo papel que ja nao pode editar")
        void atendente_devolve403() {
            HttpHeaders cabecalhos = new HttpHeaders();
            cabecalhos.setBearerAuth(ApoioAutenticacao.login(http, EMAIL_ANA, SENHA_ATENDENTE).accessToken());

            ResponseEntity<String> resposta = http.exchange(
                    "/api/v1/automacao/config", HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        }

        @Test
        @DisplayName("gestor le valor, faixa e unidade do parametro de teste")
        void gestor_leValorFaixaEUnidade() {
            ResponseEntity<String> resposta = listarComoGestor();

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(resposta.getBody())
                    .contains("\"chave\":\"" + CHAVE_TESTE + "\"")
                    .contains("\"valor\":\"10\"")
                    .contains("\"unidade\":\"minutos\"")
                    .contains("\"valorMin\":1")
                    .contains("\"valorMax\":100");
        }

        @Test
        @DisplayName("subgestor tambem le — mesma autorizacao do PUT, nao so o gestor")
        void subgestor_tambemLe() {
            HttpHeaders cabecalhos = new HttpHeaders();
            cabecalhos.setBearerAuth(
                    ApoioAutenticacao.login(http, EMAIL_SUBGESTOR, SENHA_SUBGESTOR).accessToken());

            ResponseEntity<String> resposta = http.exchange(
                    "/api/v1/automacao/config", HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        }

        @Test
        @DisplayName("administrador pode ler e editar configuracao")
        void administrador_leEEdita() {
            String token = ApoioAutenticacao.login(
                            http, EMAIL_ADMINISTRADOR, SENHA_ADMINISTRADOR)
                    .accessToken();
            HttpHeaders cabecalhos = new HttpHeaders();
            cabecalhos.setBearerAuth(token);

            ResponseEntity<String> leitura = http.exchange(
                    "/api/v1/automacao/config",
                    HttpMethod.GET,
                    new HttpEntity<>(cabecalhos),
                    String.class);
            assertThat(leitura.getStatusCode()).isEqualTo(HttpStatus.OK);

            cabecalhos.setContentType(MediaType.APPLICATION_JSON);
            ResponseEntity<String> edicao = http.exchange(
                    "/api/v1/automacao/config/" + CHAVE_TESTE,
                    HttpMethod.PUT,
                    new HttpEntity<>(java.util.Map.of("valor", "33"), cabecalhos),
                    String.class);
            assertThat(edicao.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(edicao.getBody()).contains("\"valor\":\"33\"");
        }

        @Test
        @DisplayName("valor editado pelo PUT aparece na proxima leitura do GET")
        void valorEditado_apareceNaProximaLeitura() {
            HttpHeaders cabecalhos = new HttpHeaders();
            cabecalhos.setBearerAuth(ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken());
            cabecalhos.setContentType(MediaType.APPLICATION_JSON);
            http.exchange(
                    "/api/v1/automacao/config/" + CHAVE_TESTE,
                    HttpMethod.PUT,
                    new HttpEntity<>(java.util.Map.of("valor", "77"), cabecalhos),
                    String.class);

            ResponseEntity<String> resposta = listarComoGestor();

            assertThat(resposta.getBody()).contains("\"valor\":\"77\"");
        }

        private ResponseEntity<String> listarComoGestor() {
            HttpHeaders cabecalhos = new HttpHeaders();
            cabecalhos.setBearerAuth(ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken());
            return http.exchange(
                    "/api/v1/automacao/config", HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);
        }
    }

    @Nested
    @DisplayName("feature flags")
    class Flags {

        private static final String CHAVE_FLAG = "e07-flag-de-teste";

        @BeforeEach
        void prepararFlag() {
            jdbc.update("DELETE FROM feature_flag WHERE chave = ?", CHAVE_FLAG);
            jdbc.update(
                    "INSERT INTO feature_flag (chave, habilitado, descricao) VALUES (?, TRUE, 'flag de teste E07')",
                    CHAVE_FLAG);
        }

        @Test
        @DisplayName("flag desligada some de /api/v1/config/features")
        void flagDesligada_someDeConfigFeatures() {
            assertThat(featuresHabilitadas()).contains(CHAVE_FLAG);

            jdbc.update("UPDATE feature_flag SET habilitado = FALSE WHERE chave = ?", CHAVE_FLAG);

            assertThat(featuresHabilitadas()).doesNotContain(CHAVE_FLAG);
        }

        private String featuresHabilitadas() {
            HttpHeaders cabecalhos = new HttpHeaders();
            cabecalhos.setBearerAuth(ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken());
            ResponseEntity<String> resposta = http.exchange(
                    "/api/v1/config/features", HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);
            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
            return resposta.getBody();
        }
    }

    /**
     * {@code POST /internal/v1/eventos} (E16 §Bloco 3): a Automacao reporta telemetria operacional.
     *
     * <p>{@code status_automacao_telemetria} e singleton (id=1, incrementado por {@link
     * com.synapse.crm.automacaoconfig.infrastructure.persistencia.StatusAutomacaoTelemetriaRepositorioJpa}),
     * entao "persiste" aqui significa "o contador subiu", nao "uma linha nova apareceu" — os testes
     * negativos leem o contador antes e depois e provam que ele nao se mexeu.
     */
    @Nested
    @DisplayName("POST /internal/v1/eventos")
    class Eventos {

        @Test
        @DisplayName("evento valido incrementa o contador certo em status_automacao_telemetria")
        void eventoValido_incrementaContador() {
            long antes = mensagensEnviadas();

            ResponseEntity<String> resposta = postarEvento(TOKEN_VALIDO, "\"MENSAGEM_ENVIADA\"");

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
            assertThat(mensagensEnviadas()).isEqualTo(antes + 1);
            assertThat(conexaoAtiva()).isTrue();
        }

        @Test
        @DisplayName("sem X-Synapse-Token, devolve 401 e nada e gravado")
        void semToken_devolve401ENadaGrava() {
            long antes = mensagensEnviadas();

            ResponseEntity<String> resposta = http.exchange(
                    "/internal/v1/eventos",
                    HttpMethod.POST,
                    new HttpEntity<>(corpo("\"MENSAGEM_ENVIADA\""), semSynapseToken()),
                    String.class);

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
            assertThat(mensagensEnviadas()).isEqualTo(antes);
        }

        @Test
        @DisplayName("com X-Synapse-Token errado, devolve 401 e nada e gravado")
        void tokenErrado_devolve401ENadaGrava() {
            long antes = mensagensEnviadas();

            ResponseEntity<String> resposta = postarEvento("token-forjado", "\"MENSAGEM_ENVIADA\"");

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
            assertThat(mensagensEnviadas()).isEqualTo(antes);
        }

        @Test
        @DisplayName("payload sem 'tipo' devolve 400 e nada e gravado")
        void payloadSemTipo_devolve400ENadaGrava() {
            long antes = mensagensEnviadas();

            ResponseEntity<String> resposta = http.exchange(
                    "/internal/v1/eventos",
                    HttpMethod.POST,
                    new HttpEntity<>("{}", comSynapseTokenEJson(TOKEN_VALIDO)),
                    String.class);

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(mensagensEnviadas()).isEqualTo(antes);
        }

        @Test
        @DisplayName("tipo de evento desconhecido devolve 400 e nada e gravado")
        void tipoDesconhecido_devolve400ENadaGrava() {
            long antes = mensagensEnviadas();

            ResponseEntity<String> resposta = postarEvento(TOKEN_VALIDO, "\"EVENTO_QUE_NAO_EXISTE\"");

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(mensagensEnviadas()).isEqualTo(antes);
        }

        /**
         * O negativo que importa (enunciado do Bloco 3): {@code /internal/v1} e autenticado só por
         * {@code X-Synapse-Token} — o filtro correspondente nem olha para o cabecalho
         * {@code Authorization}. Um JWT humano, por mais legitimo que seja para o resto da API, nao
         * abre a porta de servico.
         */
        @Test
        @DisplayName("JWT de usuario humano nao abre /internal/v1")
        void jwtHumano_naoAbreInternalV1() {
            long antes = mensagensEnviadas();
            String jwtDoGestor = ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken();

            HttpHeaders cabecalhos = new HttpHeaders();
            cabecalhos.setBearerAuth(jwtDoGestor);
            cabecalhos.setContentType(MediaType.APPLICATION_JSON);
            ResponseEntity<String> resposta = http.exchange(
                    "/internal/v1/eventos",
                    HttpMethod.POST,
                    new HttpEntity<>(corpo("\"MENSAGEM_ENVIADA\""), cabecalhos),
                    String.class);

            assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
            assertThat(mensagensEnviadas()).isEqualTo(antes);
        }

        private ResponseEntity<String> postarEvento(String token, String tipoJson) {
            return http.exchange(
                    "/internal/v1/eventos",
                    HttpMethod.POST,
                    new HttpEntity<>(corpo(tipoJson), comSynapseTokenEJson(token)),
                    String.class);
        }

        private String corpo(String tipoJson) {
            return "{\"tipo\":" + tipoJson + "}";
        }

        private HttpHeaders comSynapseTokenEJson(String token) {
            HttpHeaders cabecalhos = new HttpHeaders();
            cabecalhos.set("X-Synapse-Token", token);
            cabecalhos.setContentType(MediaType.APPLICATION_JSON);
            return cabecalhos;
        }

        private HttpHeaders semSynapseToken() {
            HttpHeaders cabecalhos = new HttpHeaders();
            cabecalhos.setContentType(MediaType.APPLICATION_JSON);
            return cabecalhos;
        }

        private long mensagensEnviadas() {
            return jdbc.queryForObject(
                    "SELECT mensagens_enviadas FROM status_automacao_telemetria WHERE id = 1", Long.class);
        }

        private boolean conexaoAtiva() {
            return Boolean.TRUE.equals(jdbc.queryForObject(
                    "SELECT conexao_automacao_ativa FROM status_automacao_telemetria WHERE id = 1",
                    Boolean.class));
        }
    }

    // --- apoio ------------------------------------------------------------

    private ResponseEntity<String> comToken(String token, String url) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", token);
        return http.exchange(url, HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);
    }

    private static HttpEntity<Void> semCabecalhos() {
        return new HttpEntity<>(new HttpHeaders());
    }
}
