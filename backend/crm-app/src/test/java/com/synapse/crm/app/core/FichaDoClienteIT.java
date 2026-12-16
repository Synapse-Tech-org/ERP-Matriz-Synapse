package com.synapse.crm.app.core;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.*;
import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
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

import com.synapse.crm.app.PostgresIT;

/** E253: dados do cliente editados a mao na ficha e gestao dos campos da instancia. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
class FichaDoClienteIT extends PostgresIT {

    private static final String GESTAO = "/api/v1/campos-customizados";
    private static final String ANIVERSARIO = "fidelizacao.aniversario.habilitado";

    @Autowired
    private TestRestTemplate http;

    @Autowired
    private JdbcTemplate jdbc;

    private final ObjectMapper json = new ObjectMapper();
    private UUID lead;
    private String ana;
    private String bruno;
    private String gestor;
    private List<Map<String, Object>> catalogoOriginal;
    private String aniversarioOriginal;

    @BeforeEach
    void preparar() {
        ana = login(http, EMAIL_ANA, SENHA_ATENDENTE).accessToken();
        bruno = login(http, EMAIL_BRUNO, SENHA_ATENDENTE).accessToken();
        gestor = login(http, EMAIL_GESTOR, SENHA_GESTOR).accessToken();
        catalogoOriginal = jdbc.queryForList("SELECT chave FROM campo_customizado");
        aniversarioOriginal = jdbc.queryForObject(
                "SELECT valor FROM configuracao_automacao WHERE chave = ?", String.class, ANIVERSARIO);
        jdbc.update("DELETE FROM campo_customizado WHERE chave LIKE 'e253%' OR chave = 'data_nascimento'");
        lead = UUID.randomUUID();
        jdbc.update(
                "INSERT INTO lead (id, nome, atendente_responsavel_id, status_basico) VALUES "
                        + "(?, 'E253-Cliente', (SELECT id FROM usuario WHERE email = ?), 'EM_ATENDIMENTO')",
                lead, EMAIL_ANA);
    }

    @AfterEach
    void limpar() {
        jdbc.update("DELETE FROM lead WHERE id = ?", lead);
        jdbc.update("DELETE FROM campo_customizado WHERE chave LIKE 'e253%' OR chave = 'data_nascimento'");
        aniversario(aniversarioOriginal);
        assertThat(jdbc.queryForList("SELECT chave FROM campo_customizado")).isSubsetOf(catalogoOriginal);
    }

    @Test
    @DisplayName("CPF grava so digitos, invalido devolve CPF_INVALIDO sem alterar e vazio limpa")
    void cpfNaFicha() {
        assertThat(editar(Map.of("cpf", "529.982.247-25")).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(coluna("cpf")).isEqualTo("52998224725");

        var recusada = editar(Map.of("cpf", "529.982.247-24"));
        assertThat(recusada.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(recusada.getBody()).contains("CPF_INVALIDO").doesNotContain("52998224724");
        assertThat(coluna("cpf")).isEqualTo("52998224725");

        assertThat(editar(Map.of("cpf", "")).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(coluna("cpf")).isNull();
    }

    @Test
    @DisplayName("e-mail valido salva, invalido devolve EMAIL_INVALIDO e vazio limpa")
    void emailNaFicha() {
        assertThat(editar(Map.of("email", " maria@cliente.com ")).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(coluna("email")).isEqualTo("maria@cliente.com");

        var recusada = editar(Map.of("email", "maria@cliente"));
        assertThat(recusada.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(recusada.getBody()).contains("EMAIL_INVALIDO");

        assertThat(editar(Map.of("email", "")).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(coluna("email")).isNull();
    }

    @Test
    @DisplayName("gravar um campo preserva os demais e nao e barrado por outro obrigatorio vazio")
    void gravaSoUmCampo() {
        campo("e253_convenio", "TEXTO", false);
        campo("e253_retorno", "DATA", false);
        campo("e253_obrigatorio", "TEXTO", true);

        assertThat(gravar(ana, "e253_convenio", "Unimed").getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(gravar(ana, "e253_retorno", "2030-01-31").getStatusCode()).isEqualTo(HttpStatus.OK);

        assertThat(dado("e253_convenio")).isEqualTo("Unimed");
        assertThat(dado("e253_retorno")).isEqualTo("2030-01-31T00:00:00Z");

        assertThat(gravar(ana, "e253_convenio", "").getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(dado("e253_convenio")).isNull();
        assertThat(dado("e253_retorno")).isEqualTo("2030-01-31T00:00:00Z");
    }

    @Test
    @DisplayName("campo recusa obrigatorio vazio, chave desconhecida, objeto e nascimento no futuro")
    void recusasDoCampo() {
        campo("e253_obrigatorio", "TEXTO", true);
        campo("data_nascimento", "DATA", false);

        assertThat(gravar(ana, "e253_obrigatorio", "").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(gravar(ana, "e253_fantasma", "x").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(gravar(ana, "e253_obrigatorio", Map.of("a", "b")).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(gravar(ana, "data_nascimento", "2999-01-01").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(gravar(ana, "data_nascimento", "1990-05-21").getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(dado("data_nascimento")).isEqualTo("1990-05-21T00:00:00Z");
    }

    @Test
    @DisplayName("lead de colega responde 404 na gravacao de campo")
    void colegaNaoGrava() {
        campo("e253_convenio", "TEXTO", false);

        assertThat(gravar(bruno, "e253_convenio", "Unimed").getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(dado("e253_convenio")).isNull();
    }

    @Test
    @DisplayName("gestor cria, edita e reordena; atendente nao alcanca a gestao")
    void gestaoCriaEditaReordena() throws Exception {
        assertThat(chamar(ana, HttpMethod.GET, GESTAO + "/gestao", null).getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(chamar(ana, HttpMethod.POST, GESTAO, definicao("E253 Plano", "TEXTO")).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);

        var criado = chamar(gestor, HttpMethod.POST, GESTAO, definicao("E253 Número do plano", "TEXTO"));
        assertThat(criado.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(json.readTree(criado.getBody()).path("chave").asText()).isEqualTo("e253_numero_do_plano");

        var repetido = chamar(gestor, HttpMethod.POST, GESTAO, definicao("e253 numero do plano", "TEXTO"));
        assertThat(repetido.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(repetido.getBody()).contains("CAMPO_JA_EXISTE");

        assertThat(chamar(gestor, HttpMethod.POST, GESTAO, definicao("E253 Faixa", "LISTA")).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);

        var editado = chamar(gestor, HttpMethod.PUT, GESTAO + "/e253_numero_do_plano",
                Map.of("rotulo", "E253 Carteirinha", "tipo", "TEXTO", "obrigatorio", true, "filtravel", true));
        assertThat(editado.getStatusCode()).isEqualTo(HttpStatus.OK);
        var corpo = json.readTree(editado.getBody());
        assertThat(corpo.path("chave").asText()).isEqualTo("e253_numero_do_plano");
        assertThat(corpo.path("obrigatorio").asBoolean()).isTrue();

        chamar(gestor, HttpMethod.POST, GESTAO, definicao("E253 Segundo", "NUMERO"));
        List<String> chaves = chavesAtivas();
        List<String> invertidas = new java.util.ArrayList<>(chaves);
        java.util.Collections.reverse(invertidas);
        assertThat(chamar(gestor, HttpMethod.PUT, GESTAO + "/ordem", Map.of("chaves", invertidas)).getStatusCode())
                .isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(chavesAtivas()).containsExactlyElementsOf(invertidas);
        assertThat(chamar(gestor, HttpMethod.PUT, GESTAO + "/ordem", Map.of("chaves", List.of("e253_segundo")))
                        .getStatusCode())
                .isEqualTo(HttpStatus.CONFLICT);
        chamar(gestor, HttpMethod.PUT, GESTAO + "/ordem", Map.of("chaves", chaves));
    }

    @Test
    @DisplayName("tipo muda sem dado gravado e e recusado quando algum cliente ja preencheu")
    void tipoSoMudaSemDado() {
        campo("e253_peso", "TEXTO", false);
        var comoNumero = Map.of("rotulo", "E253 Peso", "tipo", "NUMERO");

        assertThat(chamar(gestor, HttpMethod.PUT, GESTAO + "/e253_peso", comoNumero).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        gravar(ana, "e253_peso", "70");

        var recusada = chamar(gestor, HttpMethod.PUT, GESTAO + "/e253_peso",
                Map.of("rotulo", "E253 Peso", "tipo", "TEXTO"));
        assertThat(recusada.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(recusada.getBody()).contains("TIPO_COM_DADOS");
    }

    @Test
    @DisplayName("desativado sai da ficha, o valor fica no banco e sobrevive ao salvar a ficha inteira")
    void desativarEsconde() {
        campo("e253_antigo", "TEXTO", false);
        campo("e253_atual", "TEXTO", false);
        gravar(ana, "e253_antigo", "guardar");

        assertThat(chamar(gestor, HttpMethod.PUT, GESTAO + "/e253_antigo/ativo", Map.of("ativo", false))
                        .getStatusCode())
                .isEqualTo(HttpStatus.OK);

        assertThat(chamar(ana, HttpMethod.GET, GESTAO, null).getBody()).doesNotContain("e253_antigo");
        assertThat(gravar(ana, "e253_antigo", "outro").getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        Map<String, Object> ficha = new HashMap<>();
        ficha.put("e253_atual", "novo");
        assertThat(editar(Map.of("dadosCustomizados", ficha)).getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(dado("e253_antigo")).isEqualTo("guardar");
        assertThat(dado("e253_atual")).isEqualTo("novo");

        var recriado = chamar(gestor, HttpMethod.POST, GESTAO, definicao("e253 antigo", "TEXTO"));
        assertThat(recriado.getBody()).contains("CAMPO_DESATIVADO_JA_EXISTE");

        chamar(gestor, HttpMethod.PUT, GESTAO + "/e253_antigo/ativo", Map.of("ativo", true));
        assertThat(chamar(ana, HttpMethod.GET, GESTAO, null).getBody()).contains("e253_antigo");
    }

    @Test
    @DisplayName("data de nascimento e sempre DATA e nao sai com o aniversario ligado")
    void nascimentoReservado() {
        var comoTexto = chamar(gestor, HttpMethod.POST, GESTAO, definicao("Data de nascimento", "TEXTO"));
        assertThat(comoTexto.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(comoTexto.getBody()).contains("TIPO_RESERVADO");
        assertThat(chamar(gestor, HttpMethod.POST, GESTAO, definicao("Data de nascimento", "DATA")).getStatusCode())
                .isEqualTo(HttpStatus.CREATED);
        assertThat(chamar(gestor, HttpMethod.PUT, GESTAO + "/data_nascimento",
                        Map.of("rotulo", "Data de nascimento", "tipo", "TEXTO")).getBody())
                .contains("TIPO_RESERVADO");

        aniversario("true");
        var bloqueada = chamar(gestor, HttpMethod.PUT, GESTAO + "/data_nascimento/ativo", Map.of("ativo", false));
        assertThat(bloqueada.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(bloqueada.getBody()).contains("ANIVERSARIO_LIGADO");
        assertThat(chamar(gestor, HttpMethod.GET, GESTAO + "/gestao", null).getBody())
                .contains("\"desativacaoBloqueada\":true");

        aniversario("false");
        assertThat(chamar(gestor, HttpMethod.PUT, GESTAO + "/data_nascimento/ativo", Map.of("ativo", false))
                        .getStatusCode())
                .isEqualTo(HttpStatus.OK);
    }

    /** Pelo endpoint, como a tela: gravar direto no banco deixaria o valor antigo no cache. */
    private void aniversario(String valor) {
        assertThat(chamar(gestor, HttpMethod.PUT, "/api/v1/automacao/fidelizacao/configuracao/" + ANIVERSARIO,
                        Map.of("valor", valor))
                .getStatusCode())
                .isEqualTo(HttpStatus.OK);
    }

    private void campo(String chave, String tipo, boolean obrigatorio) {
        jdbc.update(
                "INSERT INTO campo_customizado (chave, rotulo, tipo, obrigatorio, filtravel, ordem) "
                        + "VALUES (?, ?, ?, ?, false, 50)",
                chave, chave, tipo, obrigatorio);
    }

    private List<String> chavesAtivas() {
        return jdbc.queryForList(
                "SELECT chave FROM campo_customizado WHERE ativo ORDER BY ordem, chave", String.class);
    }

    private String coluna(String nome) {
        return jdbc.queryForObject("SELECT " + nome + " FROM lead WHERE id = ?", String.class, lead);
    }

    private String dado(String chave) {
        return jdbc.queryForObject("SELECT dados_customizados ->> ? FROM lead WHERE id = ?", String.class, chave, lead);
    }

    private static Map<String, Object> definicao(String rotulo, String tipo) {
        return Map.of("rotulo", rotulo, "tipo", tipo);
    }

    private ResponseEntity<String> editar(Object corpo) {
        return chamar(ana, HttpMethod.PUT, "/api/v1/leads/" + lead, corpo);
    }

    private ResponseEntity<String> gravar(String token, String chave, Object valor) {
        return chamar(token, HttpMethod.PUT, "/api/v1/leads/" + lead + "/dados-customizados/" + chave,
                Map.of("valor", valor));
    }

    private ResponseEntity<String> chamar(String token, HttpMethod metodo, String url, Object corpo) {
        HttpHeaders cabecalhos = new HttpHeaders();
        cabecalhos.setBearerAuth(token);
        cabecalhos.setContentType(MediaType.APPLICATION_JSON);
        return http.exchange(url, metodo, new HttpEntity<>(corpo, cabecalhos), String.class);
    }
}
