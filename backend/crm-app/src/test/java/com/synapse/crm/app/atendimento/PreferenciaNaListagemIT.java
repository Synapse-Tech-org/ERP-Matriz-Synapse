package com.synapse.crm.app.atendimento;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ANA;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ATENDENTE;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static org.assertj.core.api.Assertions.assertThat;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.seguranca.ApoioAutenticacao;

/**
 * E244: as marcas pessoais na listagem. A inbox (lista da atendente) e a fila operacional (gestao) trazem
 * {@code marcadaNaoLida}, {@code fixado}/{@code fixadoEm} e {@code silenciado}; os fixados vem antes de tudo na
 * primeira pagina, do mais recente para o mais antigo, nunca se repetem nas seguintes e continuam obedecendo a aba e os
 * filtros. A marca de um usuario nao aparece para outro, e um atendimento novo do mesmo cliente nasce sem marca.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
class PreferenciaNaListagemIT extends PostgresIT {

    private static final String PREFIXO = "E244-lista-";
    private static final int MAXIMO_DE_PAGINAS = 400;

    @Autowired
    private TestRestTemplate http;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private ObjectMapper json;

    private UUID ana;
    private String tokenAna;
    private String tokenGestor;
    private String marcador;

    @BeforeEach
    void preparar() {
        ana = jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, EMAIL_ANA);
        tokenAna = ApoioAutenticacao.login(http, EMAIL_ANA, SENHA_ATENDENTE).accessToken();
        tokenGestor = ApoioAutenticacao.login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken();
        marcador = UUID.randomUUID().toString().substring(0, 8);
        // Os fixados so tem prioridade no layout V2; os casos que nao dizem o contrario rodam com a flag ligada.
        flagAnterior = jdbc.queryForList("SELECT habilitado FROM feature_flag WHERE chave = ?", Boolean.class, LAYOUT_V2)
                .stream().findFirst().orElse(null);
        definirLayoutV2(true);
    }

    private static final String LAYOUT_V2 = "atendimentos_layout_v2";
    private Boolean flagAnterior;

    private void definirLayoutV2(boolean habilitado) {
        jdbc.update("INSERT INTO feature_flag (chave, habilitado) VALUES (?, ?)"
                + " ON CONFLICT (chave) DO UPDATE SET habilitado = EXCLUDED.habilitado", LAYOUT_V2, habilitado);
    }

    @AfterEach
    void restaurarFlag() {
        if (flagAnterior == null) jdbc.update("DELETE FROM feature_flag WHERE chave = ?", LAYOUT_V2);
        else definirLayoutV2(flagAnterior);
    }

    @AfterEach
    void limpar() {
        jdbc.update("DELETE FROM mensagem WHERE atendimento_id IN (SELECT a.id FROM atendimento a"
                + " JOIN lead l ON l.id = a.lead_id WHERE l.nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM atendimento WHERE lead_id IN (SELECT id FROM lead WHERE nome LIKE ?)", PREFIXO + "%");
        jdbc.update("DELETE FROM lead WHERE nome LIKE ?", PREFIXO + "%");
    }

    @Test
    @DisplayName("inbox: o cartao traz as tres marcas do proprio usuario")
    void inboxTrazAsTresMarcas() throws Exception {
        UUID atendimento = atendimentoDaAna("marcas", Instant.now().minusSeconds(60));
        marcar(tokenAna, HttpMethod.PUT, atendimento, "nao-lida");
        marcar(tokenAna, HttpMethod.PUT, atendimento, "fixado");
        marcar(tokenAna, HttpMethod.PUT, atendimento, "silenciado");

        JsonNode cartao = cartaoNaInbox(tokenAna, "ATIVOS", atendimento);

        assertThat(cartao.path("marcadaNaoLida").asBoolean()).isTrue();
        assertThat(cartao.path("fixado").asBoolean()).isTrue();
        assertThat(cartao.path("fixadoEm").isTextual()).isTrue();
        assertThat(cartao.path("silenciado").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("inbox: fixados primeiro (o mais recente antes), uma vez so, mesmo paginando de 2 em 2")
    void inboxFixadosPrimeiroSemRepetir() throws Exception {
        UUID antigoFixado = atendimentoDaAna("fixado-1", Instant.now().minusSeconds(3600));
        UUID recenteFixado = atendimentoDaAna("fixado-2", Instant.now().minusSeconds(7200));
        atendimentoDaAna("normal-1", Instant.now().minusSeconds(10));
        atendimentoDaAna("normal-2", Instant.now().minusSeconds(20));
        marcar(tokenAna, HttpMethod.PUT, antigoFixado, "fixado");
        jdbc.update("UPDATE atendimento_preferencia_usuario SET fixado_em = now() - interval '1 minute'"
                + " WHERE atendimento_id = ?", antigoFixado);
        marcar(tokenAna, HttpMethod.PUT, recenteFixado, "fixado");

        List<List<String>> paginas = paginasDaInbox(tokenAna, "ATIVOS", 2);

        assertThat(paginas.getFirst()).startsWith(recenteFixado.toString(), antigoFixado.toString());
        List<String> todos = paginas.stream().flatMap(List::stream).toList();
        assertThat(todos).containsOnlyOnce(recenteFixado.toString(), antigoFixado.toString());
        assertThat(paginas.subList(1, paginas.size()).stream().flatMap(List::stream).toList())
                .doesNotContain(recenteFixado.toString(), antigoFixado.toString());
        // A primeira pagina tem os 2 fixados alem das 2 normais: os fixados nao comem o tamanho.
        assertThat(paginas.getFirst()).hasSizeGreaterThanOrEqualTo(3);
    }

    @Test
    @DisplayName("inbox: o fixado continua na sua aba; nao aparece em outra visao")
    void inboxFixadoObedeceAAba() throws Exception {
        UUID ativo = atendimentoDaAna("aba-ativo", Instant.now().minusSeconds(60));
        UUID potencial = criarAtendimento(criarLead("aba-potencial", null, "IA"), null, "EM_IA");
        marcar(tokenAna, HttpMethod.PUT, ativo, "fixado");
        marcar(tokenAna, HttpMethod.PUT, potencial, "fixado");

        List<String> potenciais = paginasDaInbox(tokenAna, "POTENCIAIS", 50).stream().flatMap(List::stream).toList();
        List<String> ativos = paginasDaInbox(tokenAna, "ATIVOS", 50).stream().flatMap(List::stream).toList();

        assertThat(potenciais.getFirst()).isEqualTo(potencial.toString());
        assertThat(potenciais).doesNotContain(ativo.toString());
        assertThat(ativos.getFirst()).isEqualTo(ativo.toString());
        assertThat(ativos).doesNotContain(potencial.toString());
    }

    @Test
    @DisplayName("inbox: a marca do gestor no cartao da Ana nao aparece para a Ana")
    void inboxMarcaDeOutroUsuarioNaoAparece() throws Exception {
        UUID atendimento = atendimentoDaAna("outro", Instant.now().minusSeconds(60));
        marcar(tokenGestor, HttpMethod.PUT, atendimento, "nao-lida");
        marcar(tokenGestor, HttpMethod.PUT, atendimento, "fixado");
        marcar(tokenGestor, HttpMethod.PUT, atendimento, "silenciado");

        JsonNode daAna = cartaoNaInbox(tokenAna, "ATIVOS", atendimento);
        JsonNode doGestor = cartaoNaInbox(tokenGestor, "TODOS", atendimento);

        assertThat(daAna.path("marcadaNaoLida").asBoolean()).isFalse();
        assertThat(daAna.path("fixado").asBoolean()).isFalse();
        assertThat(daAna.path("silenciado").asBoolean()).isFalse();
        assertThat(doGestor.path("marcadaNaoLida").asBoolean()).isTrue();
        assertThat(doGestor.path("fixado").asBoolean()).isTrue();
        assertThat(doGestor.path("silenciado").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("inbox: finalizado e reaberto, o atendimento novo nasce sem marca e o lead nao fica fixado")
    void atendimentoNovoNasceSemMarca() throws Exception {
        UUID lead = criarLead("volta", ana, "EM_ATENDIMENTO");
        UUID antigo = criarAtendimento(lead, ana, "EM_ATENDIMENTO");
        mensagem(antigo, "LEAD", Instant.now().minusSeconds(600));
        marcar(tokenAna, HttpMethod.PUT, antigo, "nao-lida");
        marcar(tokenAna, HttpMethod.PUT, antigo, "fixado");
        marcar(tokenAna, HttpMethod.PUT, antigo, "silenciado");
        jdbc.update("UPDATE atendimento SET status = 'FINALIZADO', finalizado_em = now(),"
                + " iniciado_em = now() - interval '1 hour' WHERE id = ?", antigo);
        UUID novo = criarAtendimento(lead, ana, "EM_ATENDIMENTO");
        mensagem(novo, "LEAD", Instant.now().minusSeconds(5));

        List<JsonNode> cartoes = cartoesDaInbox(tokenAna, "ATIVOS").stream()
                .filter(cartao -> cartao.path("leadId").asText().equals(lead.toString())).toList();

        assertThat(cartoes).hasSize(1);
        JsonNode cartao = cartoes.getFirst();
        assertThat(cartao.path("atendimentoAtivoId").asText()).isEqualTo(novo.toString());
        assertThat(cartao.path("marcadaNaoLida").asBoolean()).isFalse();
        assertThat(cartao.path("fixado").asBoolean()).isFalse();
        assertThat(cartao.path("silenciado").asBoolean()).isFalse();
        assertThat(silenciados(tokenAna)).doesNotContain(novo.toString(), antigo.toString());
    }

    @Test
    @DisplayName("fila operacional: fixado primeiro, uma vez so, com tamanho 1; NOVAS inclui o marcado como nao lido")
    void filaOperacionalFixadosENovas() throws Exception {
        UUID fixado = atendimentoDaAna("fila-fixado", Instant.now().minusSeconds(3600));
        UUID normal1 = atendimentoDaAna("fila-normal-1", Instant.now().minusSeconds(10));
        UUID normal2 = atendimentoDaAna("fila-normal-2", Instant.now().minusSeconds(20));
        marcar(tokenGestor, HttpMethod.PUT, fixado, "fixado");

        List<List<String>> paginas = new ArrayList<>();
        String cursor = null;
        do {
            JsonNode pagina = fila(tokenGestor, "recorte=EM_ABERTO&tamanho=1"
                    + (cursor == null ? "" : "&cursor=" + cursor));
            List<String> ids = new ArrayList<>();
            pagina.path("itens").forEach(item -> ids.add(item.path("atendimentoId").asText()));
            paginas.add(ids);
            cursor = pagina.path("proximoCursor").isTextual() ? pagina.path("proximoCursor").asText() : null;
        } while (cursor != null && paginas.size() < 10);

        assertThat(paginas.getFirst()).containsExactly(fixado.toString(), normal1.toString());
        assertThat(paginas.stream().flatMap(List::stream).toList())
                .containsExactly(fixado.toString(), normal1.toString(), normal2.toString());
        JsonNode primeiro = fila(tokenGestor, "recorte=EM_ABERTO&tamanho=1").path("itens").get(0);
        assertThat(primeiro.path("fixado").asBoolean()).isTrue();
        assertThat(primeiro.path("marcadaNaoLida").asBoolean()).isFalse();

        // Sem mensagem nenhuma (nao_lidas = 0), so a marca poe o cartao em "Novas".
        assertThat(ids(fila(tokenGestor, "recorte=NOVAS&tamanho=50"))).doesNotContain(normal2.toString());
        marcar(tokenGestor, HttpMethod.PUT, normal2, "nao-lida");
        JsonNode novas = fila(tokenGestor, "recorte=NOVAS&tamanho=50");
        assertThat(ids(novas)).contains(normal2.toString());
        // A marca do gestor nao muda a fila da Ana: a lista dela nao a ve.
        assertThat(cartaoNaInbox(tokenAna, "ATIVOS", normal2).path("marcadaNaoLida").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("sem o layout V2, a inbox nao prioriza fixados: mesma ordem e mesma paginacao de antes")
    void inboxSemLayoutV2MantemAOrdemDeAntes() throws Exception {
        UUID antigoFixado = atendimentoDaAna("v1-fixado", Instant.now().minusSeconds(7200));
        UUID recente = atendimentoDaAna("v1-recente", Instant.now().minusSeconds(10));
        List<String> antesDeFixar = paginasDaInbox(tokenAna, "ATIVOS", 2).stream().flatMap(List::stream).toList();
        marcar(tokenAna, HttpMethod.PUT, antigoFixado, "fixado");

        definirLayoutV2(false);
        List<List<String>> paginas = paginasDaInbox(tokenAna, "ATIVOS", 2);

        List<String> todos = paginas.stream().flatMap(List::stream).toList();
        assertThat(todos).isEqualTo(antesDeFixar);
        assertThat(todos.indexOf(recente.toString())).isLessThan(todos.indexOf(antigoFixado.toString()));
        assertThat(paginas.getFirst()).hasSizeLessThanOrEqualTo(2);
        // A marca continua no cartao (dado pessoal); so a ordem ignora.
        assertThat(cartaoNaInbox(tokenAna, "ATIVOS", antigoFixado).path("fixado").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("sem o layout V2, a fila operacional nao prioriza fixados: mesma ordem e paginacao de antes")
    void filaSemLayoutV2MantemAOrdemDeAntes() throws Exception {
        UUID antigoFixado = atendimentoDaAna("v1-fila-fixado", Instant.now().minusSeconds(3600));
        UUID normal1 = atendimentoDaAna("v1-fila-normal-1", Instant.now().minusSeconds(10));
        UUID normal2 = atendimentoDaAna("v1-fila-normal-2", Instant.now().minusSeconds(20));
        marcar(tokenGestor, HttpMethod.PUT, antigoFixado, "fixado");

        definirLayoutV2(false);
        List<List<String>> paginas = new ArrayList<>();
        String cursor = null;
        do {
            JsonNode pagina = fila(tokenGestor, "recorte=EM_ABERTO&tamanho=1" + (cursor == null ? "" : "&cursor=" + cursor));
            paginas.add(ids(pagina));
            cursor = pagina.path("proximoCursor").isTextual() ? pagina.path("proximoCursor").asText() : null;
        } while (cursor != null && paginas.size() < 10);

        assertThat(paginas.getFirst()).containsExactly(normal1.toString());
        assertThat(paginas.stream().flatMap(List::stream).toList())
                .containsExactly(normal1.toString(), normal2.toString(), antigoFixado.toString());
    }

    private UUID atendimentoDaAna(String nome, Instant ultimaMensagem) {
        UUID atendimento = criarAtendimento(criarLead(nome, ana, "EM_ATENDIMENTO"), ana, "EM_ATENDIMENTO");
        mensagem(atendimento, "ATENDENTE", ultimaMensagem);
        return atendimento;
    }

    private void marcar(String token, HttpMethod metodo, UUID atendimento, String marca) {
        ResponseEntity<String> resposta = ApoioAutenticacao.comToken(http, token, metodo,
                "/api/v1/atendimentos/" + atendimento + "/" + marca, String.class);
        assertThat(resposta.getStatusCode()).as(metodo + " " + marca).isEqualTo(HttpStatus.NO_CONTENT);
    }

    private String silenciados(String token) {
        return ApoioAutenticacao.comToken(http, token, HttpMethod.GET, "/api/v1/atendimentos/silenciados", String.class)
                .getBody();
    }

    private JsonNode fila(String token, String parametros) throws Exception {
        String busca = URLEncoder.encode(PREFIXO + marcador, StandardCharsets.UTF_8);
        ResponseEntity<String> resposta = ApoioAutenticacao.comToken(http, token, HttpMethod.GET,
                "/api/v1/atendimentos/painel-operacional/fila?busca=" + busca + "&" + parametros, String.class);
        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        return json.readTree(resposta.getBody());
    }

    private static List<String> ids(JsonNode pagina) {
        List<String> ids = new ArrayList<>();
        pagina.path("itens").forEach(item -> ids.add(item.path("atendimentoId").asText()));
        return ids;
    }

    private JsonNode cartaoNaInbox(String token, String visao, UUID atendimento) throws Exception {
        return cartoesDaInbox(token, visao).stream()
                .filter(cartao -> cartao.path("atendimentoId").asText().equals(atendimento.toString())
                        || cartao.path("atendimentoAtivoId").asText().equals(atendimento.toString()))
                .findFirst()
                .orElseThrow(() -> new AssertionError("cartao " + atendimento + " fora da inbox " + visao));
    }

    private List<JsonNode> cartoesDaInbox(String token, String visao) throws Exception {
        List<JsonNode> cartoes = new ArrayList<>();
        String cursor = null;
        int paginas = 0;
        do {
            JsonNode pagina = paginaDaInbox(token, visao, 100, cursor);
            pagina.path("itens").forEach(cartoes::add);
            cursor = pagina.path("proximoCursor").isTextual() ? pagina.path("proximoCursor").asText() : null;
        } while (cursor != null && ++paginas < MAXIMO_DE_PAGINAS);
        return cartoes;
    }

    private List<List<String>> paginasDaInbox(String token, String visao, int limite) throws Exception {
        List<List<String>> paginas = new ArrayList<>();
        String cursor = null;
        do {
            JsonNode pagina = paginaDaInbox(token, visao, limite, cursor);
            List<String> ids = new ArrayList<>();
            pagina.path("itens").forEach(item -> {
                if ("CLIENTE".equals(item.path("tipo").asText())) ids.add(item.path("atendimentoId").asText());
            });
            paginas.add(ids);
            cursor = pagina.path("proximoCursor").isTextual() ? pagina.path("proximoCursor").asText() : null;
        } while (cursor != null && paginas.size() < MAXIMO_DE_PAGINAS);
        return paginas;
    }

    private JsonNode paginaDaInbox(String token, String visao, int limite, String cursor) throws Exception {
        String caminho = "/api/v1/atendimentos/inbox?visao=" + visao + "&limite=" + limite
                + (cursor == null ? "" : "&cursor=" + cursor);
        ResponseEntity<String> resposta = ApoioAutenticacao.comToken(http, token, HttpMethod.GET, caminho, String.class);
        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.OK);
        return json.readTree(resposta.getBody());
    }

    private UUID criarLead(String nome, UUID dono, String status) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO lead (id, nome, atendente_responsavel_id, status_basico)"
                + " VALUES (?, ?, ?, ?::status_basico_lead)", id, PREFIXO + marcador + "-" + nome, dono, status);
        return id;
    }

    private UUID criarAtendimento(UUID leadId, UUID atendenteId, String status) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO atendimento (id, lead_id, atendente_id, status, iniciado_em)"
                + " VALUES (?, ?, ?, ?::status_atendimento, now())", id, leadId, atendenteId, status);
        return id;
    }

    private void mensagem(UUID atendimento, String remetente, Instant enviadoEm) {
        jdbc.update("INSERT INTO mensagem (id, atendimento_id, remetente_tipo, tipo, conteudo, status_entrega, enviado_em)"
                + " VALUES (?, ?, ?::remetente_tipo, 'TEXTO'::tipo_mensagem, 'oi', 'ENVIADO'::status_entrega, ?)",
                UUID.randomUUID(), atendimento, remetente, Timestamp.from(enviadoEm));
    }
}
