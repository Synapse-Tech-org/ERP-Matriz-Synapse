package com.synapse.crm.app.catalogo;

import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_ANA;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.EMAIL_SUBGESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_ATENDENTE;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_GESTOR;
import static com.synapse.crm.app.seguranca.ApoioAutenticacao.SENHA_SUBGESTOR;
import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import org.awaitility.Awaitility;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;

/** Produtos pela API publica (desenho, secoes 3.1 e 3.2). */
class ProdutosIT extends CatalogoDeProdutosITBase {

    @Test
    @DisplayName("CRUD: cria com versao 0, le, altera com versao e registra CRIADO/ALTERADO com antes e depois")
    void crud() {
        JsonNode criado = criar("Furadeira 500W", "FUR-500", Map.of("preco", 189.90, "estoque", 3));
        assertThat(criado.path("versao").asInt()).isZero();
        assertThat(criado.path("valores").path("preco").decimalValue()).isEqualByComparingTo("189.90");
        assertThat(criado.path("ativo").asBoolean()).isTrue();
        assertThat(criado.path("origem").asText()).isEqualTo("MANUAL");
        UUID id = id(criado);

        JsonNode lido = esperar(chamar(HttpMethod.GET, PRODUTOS + "/" + id, null, admin()), HttpStatus.OK);
        assertThat(lido.path("codigo").asText()).isEqualTo("FUR-500");

        JsonNode alterado = esperar(chamar(HttpMethod.PUT, PRODUTOS + "/" + id, Map.of("versao", 0, "nome",
                "Furadeira 500W Pro", "codigo", "FUR-500", "valores", Map.of("preco", 199.90, "estoque", 3)), admin()),
                HttpStatus.OK);
        assertThat(alterado.path("versao").asInt()).isEqualTo(1);
        assertThat(alterado.path("nome").asText()).isEqualTo("Furadeira 500W Pro");

        JsonNode eventos = esperar(chamar(HttpMethod.GET, PRODUTOS + "/" + id + "/eventos", null, admin()), HttpStatus.OK);
        assertThat(eventos).hasSize(2);
        assertThat(eventos.get(0).path("tipo").asText()).isEqualTo("ALTERADO");
        assertThat(eventos.get(0).path("alteracoes").path("preco").get(1).decimalValue()).isEqualByComparingTo("199.90");
        assertThat(eventos.get(0).path("alteracoes").has("estoque")).isFalse();
        assertThat(eventos.get(1).path("tipo").asText()).isEqualTo("CRIADO");
    }

    @Test
    @DisplayName("validacao por tipo: VALORES_INVALIDOS com erros [{campo, motivo}] e motivo = ErroDeCampo.Motivo")
    void validacaoPorTipo() {
        JsonNode corpo = esperar(chamar(HttpMethod.POST, PRODUTOS, Map.of("nome", "X", "valores",
                Map.of("preco", "caro", "estoque", "muito", "inexistente", 1)), admin()), HttpStatus.UNPROCESSABLE_ENTITY);

        assertThat(corpo.path("codigo").asText()).isEqualTo("CATALOGO_VALORES_INVALIDOS");
        Map<String, String> erros = new HashMap<>();
        corpo.path("erros").forEach(e -> erros.put(e.path("campo").asText(), e.path("motivo").asText()));
        assertThat(erros).containsEntry("preco", "NUMERO_INVALIDO").containsEntry("estoque", "NUMERO_INVALIDO")
                .containsEntry("inexistente", "COLUNA_INEXISTENTE");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto", Long.class)).isZero();
    }

    @Test
    @DisplayName("obrigatorias: nome vazio e coluna obrigatoria sem valor sao recusados com o campo certo")
    void obrigatorias() {
        criarColuna(Map.of("rotulo", "Marca", "tipo", "TEXTO", "obrigatoria", true));

        JsonNode corpo = esperar(chamar(HttpMethod.POST, PRODUTOS, Map.of("nome", " ", "valores", Map.of()), admin()),
                HttpStatus.UNPROCESSABLE_ENTITY);

        Map<String, String> erros = new HashMap<>();
        corpo.path("erros").forEach(e -> erros.put(e.path("campo").asText(), e.path("motivo").asText()));
        assertThat(erros).containsEntry("nome", "OBRIGATORIO").containsEntry("marca", "OBRIGATORIO");
        criar("Com marca", null, Map.of("marca", "Bosch"));
    }

    @Test
    @DisplayName("codigo unico sem diferenciar maiusculas; excluido libera o codigo; restaurar com codigo em uso e 409")
    void codigoUnico() {
        UUID primeiro = id(criar("Primeiro", "ABC-1", Map.of()));
        esperarFalha(chamar(HttpMethod.POST, PRODUTOS, Map.of("nome", "Segundo", "codigo", "abc-1"), admin()),
                HttpStatus.CONFLICT, "CODIGO_EM_USO");

        esperar(chamar(HttpMethod.DELETE, PRODUTOS + "/" + primeiro, null, admin()), HttpStatus.NO_CONTENT);
        criar("Segundo", "abc-1", Map.of());

        esperarFalha(chamar(HttpMethod.POST, PRODUTOS + "/" + primeiro + "/restaurar", null, admin()),
                HttpStatus.CONFLICT, "CODIGO_EM_USO");
    }

    @Test
    @DisplayName("versao antiga: 409 CONFLITO_DE_VERSAO com o produto atual em 'atual'; sem versao: 400")
    void conflitoDeVersao() {
        UUID id = id(criar("Produto", null, Map.of("estoque", 1)));
        esperar(chamar(HttpMethod.PUT, PRODUTOS + "/" + id, Map.of("versao", 0, "nome", "Produto", "valores",
                Map.of("estoque", 2)), admin()), HttpStatus.OK);

        JsonNode corpo = esperar(chamar(HttpMethod.PUT, PRODUTOS + "/" + id, Map.of("versao", 0, "nome", "Outro",
                "valores", Map.of("estoque", 9)), admin()), HttpStatus.CONFLICT);

        assertThat(corpo.path("codigo").asText()).isEqualTo("CATALOGO_CONFLITO_DE_VERSAO");
        assertThat(corpo.path("atual").path("versao").asInt()).isEqualTo(1);
        assertThat(corpo.path("atual").path("valores").path("estoque").asInt()).isEqualTo(2);
        esperarFalha(chamar(HttpMethod.PUT, PRODUTOS + "/" + id, Map.of("nome", "Sem versao"), admin()),
                HttpStatus.BAD_REQUEST, "ENTRADA_INVALIDA");
    }

    @Test
    @DisplayName("ativo pelo PUT (interruptor da tela) e pelo PATCH: eventos DESATIVADO e ATIVADO")
    void ativo() {
        UUID id = id(criar("Lampada", null, Map.of()));

        JsonNode desativado = esperar(chamar(HttpMethod.PUT, PRODUTOS + "/" + id, Map.of("versao", 0, "nome", "Lampada",
                "valores", Map.of(), "ativo", false), admin()), HttpStatus.OK);
        assertThat(desativado.path("ativo").asBoolean()).isFalse();
        JsonNode ativado = esperar(chamar(HttpMethod.PATCH, PRODUTOS + "/" + id + "/ativo",
                Map.of("ativo", true, "versao", 1), admin()), HttpStatus.OK);
        assertThat(ativado.path("ativo").asBoolean()).isTrue();

        JsonNode eventos = esperar(chamar(HttpMethod.GET, PRODUTOS + "/" + id + "/eventos", null, admin()), HttpStatus.OK);
        assertThat(eventos.findValuesAsText("tipo")).containsExactly("ATIVADO", "DESATIVADO", "CRIADO");
    }

    @Test
    @DisplayName("exclusao logica e idempotente; some da lista e do GET; restaurar devolve")
    void exclusaoERestauracao() {
        UUID id = id(criar("Parafuso", "PAR-1", Map.of()));

        esperar(chamar(HttpMethod.DELETE, PRODUTOS + "/" + id, null, admin()), HttpStatus.NO_CONTENT);
        esperar(chamar(HttpMethod.DELETE, PRODUTOS + "/" + id, null, admin()), HttpStatus.NO_CONTENT);
        esperarFalha(chamar(HttpMethod.GET, PRODUTOS + "/" + id, null, admin()), HttpStatus.NOT_FOUND, "NAO_ENCONTRADO");
        assertThat(esperar(chamar(HttpMethod.GET, PRODUTOS, null, admin()), HttpStatus.OK).path("itens")).isEmpty();
        assertThat(jdbc.queryForObject("SELECT excluido_em IS NOT NULL FROM produto WHERE id = ?", Boolean.class, id))
                .isTrue();

        JsonNode restaurado = esperar(chamar(HttpMethod.POST, PRODUTOS + "/" + id + "/restaurar", null, admin()),
                HttpStatus.OK);
        assertThat(restaurado.path("codigo").asText()).isEqualTo("PAR-1");
        JsonNode eventos = esperar(chamar(HttpMethod.GET, PRODUTOS + "/" + id + "/eventos", null, admin()), HttpStatus.OK);
        assertThat(eventos.findValuesAsText("tipo")).containsExactly("RESTAURADO", "EXCLUIDO", "CRIADO");
    }

    @Test
    @DisplayName("keyset: 237 produtos em paginas de 50 sem pular nem repetir, nas quatro ordens")
    void keysetSemPularNemRepetir() {
        Set<UUID> inseridos = new LinkedHashSet<>(inserirDireto(237, "Item"));
        jdbc.update("UPDATE produto SET atualizado_em = now() - (random() * interval '10 seconds')");
        jdbc.update("UPDATE produto SET atualizado_em = (SELECT min(atualizado_em) FROM produto) WHERE nome LIKE 'Item 000%'");

        for (String ordem : List.of("nome", "-nome", "atualizado", "-atualizado")) {
            List<UUID> lidos = new ArrayList<>();
            List<String> nomes = new ArrayList<>();
            String cursor = null;
            do {
                String rota = PRODUTOS + "?limite=50&ordem=" + ordem + (cursor == null ? "" : "&cursor=" + cursor);
                JsonNode pagina = esperar(chamar(HttpMethod.GET, rota, null, admin()), HttpStatus.OK);
                pagina.path("itens").forEach(p -> {
                    lidos.add(id(p));
                    nomes.add(p.path("nome").asText());
                });
                cursor = pagina.path("proximoCursor").isNull() ? null : pagina.path("proximoCursor").asText(null);
            } while (cursor != null);

            assertThat(lidos).as(ordem).hasSize(237).doesNotHaveDuplicates().containsExactlyInAnyOrderElementsOf(inseridos);
            if (ordem.equals("nome")) {
                assertThat(nomes).isSorted();
            }
        }
    }

    @Test
    @DisplayName("busca sem acento e sem diferenciar maiusculas, por termos em qualquer ordem e pelo codigo")
    void buscaSemAcento() {
        criar("Pão de Açúcar Integral", "PAO-01", Map.of("descricao", "Pacote com 500 g"));
        criar("Feijão Carioca", "FEI-01", Map.of());

        assertThat(nomes("q=acucar PAO")).containsExactly("Pão de Açúcar Integral");
        assertThat(nomes("q=FEIJAO")).containsExactly("Feijão Carioca");
        assertThat(nomes("q=pacote")).containsExactly("Pão de Açúcar Integral");
        assertThat(nomes("q=fei-01")).containsExactly("Feijão Carioca");
        assertThat(nomes("q=arroz")).isEmpty();
    }

    @Test
    @DisplayName("filtros: ativo, f.<lista>, f.<sim_nao>, foto com/sem; coluna nao filtravel e 400 FILTRO_INVALIDO")
    void filtros() {
        criarColuna(Map.of("rotulo", "Cor", "tipo", "LISTA", "opcoes", List.of("Azul", "Vermelho")));
        criarColuna(Map.of("rotulo", "Importado", "tipo", "SIM_NAO"));
        UUID azul = id(criar("Caneta azul", null, Map.of("cor", "Azul", "importado", true)));
        criar("Caneta vermelha", null, Map.of("cor", "Vermelho", "importado", false));
        UUID inativo = id(criar("Caneta antiga", null, Map.of("cor", "Azul")));
        esperar(chamar(HttpMethod.PATCH, PRODUTOS + "/" + inativo + "/ativo", Map.of("ativo", false, "versao", 0),
                admin()), HttpStatus.OK);
        comFoto(azul);

        assertThat(nomes("f.cor=azul")).containsExactlyInAnyOrder("Caneta azul", "Caneta antiga");
        assertThat(nomes("f.cor=azul&ativo=true")).containsExactly("Caneta azul");
        assertThat(nomes("ativo=false")).containsExactly("Caneta antiga");
        assertThat(nomes("f.importado=sim")).containsExactly("Caneta azul");
        assertThat(nomes("f.importado=nao")).containsExactly("Caneta vermelha");
        assertThat(nomes("foto=com")).containsExactly("Caneta azul");
        assertThat(nomes("foto=sem")).containsExactlyInAnyOrder("Caneta vermelha", "Caneta antiga");

        JsonNode comMiniatura = esperar(chamar(HttpMethod.GET, PRODUTOS + "?foto=com", null, admin()), HttpStatus.OK);
        assertThat(comMiniatura.path("itens").get(0).path("foto").path("miniaturaUrl").asText())
                .contains(ArmazenamentoDoCatalogoEmMemoria.HOST);
        esperarFalha(chamar(HttpMethod.GET, PRODUTOS + "?f.preco=10", null, admin()), HttpStatus.BAD_REQUEST,
                "FILTRO_INVALIDO");
    }

    @Test
    @DisplayName("contagem: total e ativos, sem excluidos")
    void contagem() {
        criar("A", null, Map.of());
        UUID b = id(criar("B", null, Map.of()));
        UUID c = id(criar("C", null, Map.of()));
        esperar(chamar(HttpMethod.PATCH, PRODUTOS + "/" + b + "/ativo", Map.of("ativo", false, "versao", 0), admin()),
                HttpStatus.OK);
        esperar(chamar(HttpMethod.DELETE, PRODUTOS + "/" + c, null, admin()), HttpStatus.NO_CONTENT);

        JsonNode contagem = esperar(chamar(HttpMethod.GET, PRODUTOS + "/contagem", null, admin()), HttpStatus.OK);
        assertThat(contagem.path("total").asLong()).isEqualTo(2);
        assertThat(contagem.path("ativos").asLong()).isEqualTo(1);
    }

    @Test
    @DisplayName("produto do ERP: nome, codigo e colunas do ERP sao somente leitura; colunas manuais seguem editaveis")
    void campoDoErpSomenteLeitura() {
        criarColuna(Map.of("rotulo", "Observacao", "tipo", "TEXTO"));
        jdbc.update("UPDATE produto_coluna SET origem = 'ERP' WHERE chave = 'preco'");
        UUID id = id(criar("Do ERP", "ERP-1", Map.of("preco", 10)));
        jdbc.update("UPDATE produto SET origem = 'ERP' WHERE id = ?", id);

        esperarFalha(chamar(HttpMethod.PUT, PRODUTOS + "/" + id, Map.of("versao", 0, "nome", "Renomeado", "codigo",
                "ERP-1", "valores", Map.of("preco", 10)), admin()), HttpStatus.UNPROCESSABLE_ENTITY, "CAMPO_DO_ERP");
        esperarFalha(chamar(HttpMethod.PUT, PRODUTOS + "/" + id, Map.of("versao", 0, "nome", "Do ERP", "codigo", "ERP-1",
                "valores", Map.of("preco", 11)), admin()), HttpStatus.UNPROCESSABLE_ENTITY, "CAMPO_DO_ERP");
        JsonNode ok = esperar(chamar(HttpMethod.PUT, PRODUTOS + "/" + id, Map.of("versao", 0, "nome", "Do ERP", "codigo",
                "ERP-1", "valores", Map.of("preco", 10, "observacao", "vitrine")), admin()), HttpStatus.OK);
        assertThat(ok.path("valores").path("observacao").asText()).isEqualTo("vitrine");
    }

    @Test
    @DisplayName("flag desligada: 404 CATALOGO_DESLIGADO na lista, na escrita e nas colunas")
    void flagDesligada() {
        flag(false);
        esperarFalha(chamar(HttpMethod.GET, PRODUTOS, null, admin()), HttpStatus.NOT_FOUND, "CATALOGO_DESLIGADO");
        esperarFalha(chamar(HttpMethod.POST, PRODUTOS, Map.of("nome", "X"), admin()), HttpStatus.NOT_FOUND,
                "CATALOGO_DESLIGADO");
        esperarFalha(chamar(HttpMethod.GET, COLUNAS, null, admin()), HttpStatus.NOT_FOUND, "CATALOGO_DESLIGADO");
    }

    @Test
    @DisplayName("permissoes: atendente 403; subgestor sem automacao.produtos le (200) e nao escreve (403)")
    void permissoes() {
        String gestor = token(EMAIL_GESTOR, SENHA_GESTOR);
        String subgestor = token(EMAIL_SUBGESTOR, SENHA_SUBGESTOR);
        esperar(chamar(HttpMethod.GET, PRODUTOS, null, token(EMAIL_ANA, SENHA_ATENDENTE)), HttpStatus.FORBIDDEN);
        esperar(chamar(HttpMethod.POST, PRODUTOS, Map.of("nome", "do gestor"), gestor), HttpStatus.CREATED);
        try {
            definirCapacidadeDoSubgestor(gestor, false);
            Awaitility.await().atMost(Duration.ofSeconds(5)).untilAsserted(() -> assertThat(
                    chamar(HttpMethod.POST, PRODUTOS, Map.of("nome", "negado"), subgestor).getStatusCode())
                    .isEqualTo(HttpStatus.FORBIDDEN));

            esperar(chamar(HttpMethod.GET, PRODUTOS, null, subgestor), HttpStatus.OK);
            esperar(chamar(HttpMethod.GET, COLUNAS, null, subgestor), HttpStatus.OK);
            esperar(chamar(HttpMethod.POST, COLUNAS, Map.of("rotulo", "Negada", "tipo", "TEXTO"), subgestor),
                    HttpStatus.FORBIDDEN);
            assertThat(jdbc.queryForObject("SELECT count(*) FROM produto WHERE nome = 'negado'", Long.class)).isZero();
        } finally {
            definirCapacidadeDoSubgestor(gestor, true);
        }
    }

    private void definirCapacidadeDoSubgestor(String gestor, boolean permitida) {
        long revisao = jdbc.query(
                "SELECT revisao FROM permissao_perfil WHERE papel = CAST('SUBGESTOR' AS papel_usuario)",
                (rs, i) -> rs.getLong(1)).stream().findFirst().orElse(0L);
        esperar(chamar(HttpMethod.PUT, "/api/v1/gestao/permissoes/perfis/SUBGESTOR", Map.of("revisaoEsperada", revisao,
                "niveis", Map.of(), "acoes", Map.of("automacao.produtos", permitida)), gestor), HttpStatus.OK);
    }

    private void comFoto(UUID produto) {
        UUID imagem = jdbc.queryForObject("""
                INSERT INTO produto_imagem (produto_id, objeto, miniaturas, status, principal)
                VALUES (?, 'catalogo/original.jpg', '{"p":"catalogo/p.webp","g":"catalogo/g.webp"}', 'PRONTA', TRUE)
                RETURNING id""", UUID.class, produto);
        jdbc.update("UPDATE produto SET imagem_principal_id = ? WHERE id = ?", imagem, produto);
    }

    private List<String> nomes(String consulta) {
        JsonNode pagina = esperar(chamar(HttpMethod.GET, PRODUTOS + "?" + consulta, null, admin()), HttpStatus.OK);
        return pagina.path("itens").findValuesAsText("nome");
    }
}
