package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.context.annotation.Import;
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
 * Base dos ITs da frente A da E258: mesmo contexto Spring para todos (mesma configuracao = contexto em cache),
 * login real, catalogo zerado e flag ligada antes de cada teste. O banco e compartilhado com as outras classes,
 * entao tudo o que um teste cria e apagado no fim.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@Import(ArmazenamentoDoCatalogoEmMemoria.Config.class)
@TestPropertySource(properties = "synapse.seguranca.token-interno=" + CatalogoDeProdutosITBase.TOKEN_INTERNO)
abstract class CatalogoDeProdutosITBase extends PostgresIT {

    static final String TOKEN_INTERNO = "segredo-de-teste-do-internal-v1";
    static final String PRODUTOS = "/api/v1/automacao/produtos";
    static final String COLUNAS = PRODUTOS + "/colunas";
    static final String INTERNO = "/internal/v1/produtos";

    private static final Map<String, String> TOKENS = new HashMap<>();

    @Autowired protected TestRestTemplate http;
    @Autowired protected JdbcTemplate jdbc;
    @Autowired protected ObjectMapper mapeador;

    @BeforeEach
    void prepararCatalogo() {
        zerarCatalogo();
        flag(true);
    }

    @AfterEach
    void limparCatalogo() {
        zerarCatalogo();
        flag(false);
    }

    /** Apaga produtos, eventos e acoes; devolve as cinco colunas padrao da V150 ao estado original. */
    protected void zerarCatalogo() {
        jdbc.update("DELETE FROM produto_evento");
        jdbc.update("DELETE FROM produto_acao_em_massa");
        jdbc.update("UPDATE produto SET imagem_principal_id = NULL WHERE imagem_principal_id IS NOT NULL");
        jdbc.update("DELETE FROM produto_imagem");
        jdbc.update("DELETE FROM produto");
        jdbc.update("DELETE FROM produto_coluna WHERE chave NOT IN ('nome', 'codigo', 'preco', 'descricao', 'estoque')");
        jdbc.update("""
                UPDATE produto_coluna c SET rotulo = p.rotulo, tipo = p.tipo, ordem = p.ordem, obrigatoria = p.obrigatoria,
                       pesquisavel = p.pesquisavel, fixa = p.fixa, opcoes = NULL, visivel_para_ia = TRUE, largura = NULL,
                       ativa = TRUE, origem = 'MANUAL'
                  FROM (VALUES ('nome', 'Nome', 'TEXTO', 10, TRUE, TRUE, TRUE),
                               ('codigo', 'Código', 'TEXTO', 20, FALSE, TRUE, TRUE),
                               ('preco', 'Preço', 'MOEDA', 30, FALSE, FALSE, FALSE),
                               ('descricao', 'Descrição', 'TEXTO_LONGO', 40, FALSE, TRUE, FALSE),
                               ('estoque', 'Estoque', 'NUMERO', 50, FALSE, FALSE, FALSE))
                       AS p(chave, rotulo, tipo, ordem, obrigatoria, pesquisavel, fixa)
                 WHERE c.chave = p.chave""");
        jdbc.update("UPDATE catalogo_estado SET versao_busca = 1");
    }

    protected void flag(boolean ligada) {
        jdbc.update("UPDATE feature_flag SET habilitado = ? WHERE chave = 'automacao_produtos'", ligada);
    }

    protected String token(String email, String senha) {
        return TOKENS.computeIfAbsent(email + "|" + http.getRootUri(),
                chave -> ApoioAutenticacao.login(http, email, senha).accessToken());
    }

    protected String admin() {
        return token(ApoioAutenticacao.EMAIL_ADMINISTRADOR, ApoioAutenticacao.SENHA_ADMINISTRADOR);
    }

    protected ResponseEntity<String> chamar(HttpMethod metodo, String rota, Object corpo, String token) {
        HttpHeaders cabecalhos = new HttpHeaders();
        if (token != null) {
            cabecalhos.setBearerAuth(token);
        }
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(rota, metodo, new HttpEntity<>(corpo, cabecalhos), String.class);
    }

    protected ResponseEntity<String> interno(String rota, HttpHeaders extras) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.set("X-Synapse-Token", TOKEN_INTERNO);
        if (extras != null) {
            cabecalhos.addAll(extras);
        }
        return http.exchange(rota, HttpMethod.GET, new HttpEntity<>(cabecalhos), String.class);
    }

    protected JsonNode json(ResponseEntity<String> resposta) {
        try {
            return mapeador.readTree(resposta.getBody());
        } catch (Exception e) {
            throw new IllegalStateException("corpo nao e JSON: " + resposta.getBody(), e);
        }
    }

    protected JsonNode esperar(ResponseEntity<String> resposta, HttpStatus status) {
        assertThat(resposta.getStatusCode()).as(resposta.getBody()).isEqualTo(status);
        return resposta.getBody() == null ? null : json(resposta);
    }

    protected void esperarFalha(ResponseEntity<String> resposta, HttpStatus status, String motivo) {
        JsonNode corpo = esperar(resposta, status);
        assertThat(corpo.path("codigo").asText()).isEqualTo("CATALOGO_" + motivo);
    }

    protected JsonNode criar(String nome, String codigo, Map<String, Object> valores) {
        Map<String, Object> corpo = new LinkedHashMap<>();
        corpo.put("nome", nome);
        corpo.put("codigo", codigo);
        corpo.put("valores", valores);
        return esperar(chamar(HttpMethod.POST, PRODUTOS, corpo, admin()), HttpStatus.CREATED);
    }

    protected JsonNode criarColuna(Map<String, Object> corpo) {
        return esperar(chamar(HttpMethod.POST, COLUNAS, corpo, admin()), HttpStatus.CREATED);
    }

    protected JsonNode colunaPorChave(String chave) {
        for (JsonNode coluna : esperar(chamar(HttpMethod.GET, COLUNAS, null, admin()), HttpStatus.OK)) {
            if (coluna.path("chave").asText().equals(chave)) {
                return coluna;
            }
        }
        throw new AssertionError("coluna nao encontrada: " + chave);
    }

    /** Insere em SQL, sem passar pela API: para montar volume (keyset, massa) rapido. */
    protected List<UUID> inserirDireto(int quantidade, String prefixo) {
        return jdbc.queryForList("""
                INSERT INTO produto (nome, nome_ordem, valores, busca)
                SELECT ? || ' ' || lpad(g::text, 5, '0'), lower(? || ' ' || lpad(g::text, 5, '0')), '{}'::jsonb,
                       lower(? || ' ' || lpad(g::text, 5, '0'))
                  FROM generate_series(1, ?) g
                RETURNING id""", UUID.class, prefixo, prefixo, prefixo, quantidade);
    }

    static UUID id(JsonNode no) {
        return UUID.fromString(no.path("id").asText());
    }
}
