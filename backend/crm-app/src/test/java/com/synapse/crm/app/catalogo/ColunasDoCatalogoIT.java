package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;

import com.synapse.crm.catalogo.application.busca.ReindexarBuscaUseCase;
import com.synapse.crm.sharedkernel.identidade.ContextoDeServico;

/** Colunas do catalogo (desenho, secao 3.3). */
class ColunasDoCatalogoIT extends CatalogoDeProdutosITBase {

    @Autowired private ReindexarBuscaUseCase reindexar;

    @Test
    @DisplayName("GET /colunas: as cinco padrao com exatamente os campos que o frontend le")
    void formatoDaLista() {
        JsonNode colunas = esperar(chamar(HttpMethod.GET, COLUNAS, null, admin()), HttpStatus.OK);

        assertThat(colunas.findValuesAsText("chave")).containsExactly("nome", "codigo", "preco", "descricao", "estoque");
        List<String> campos = new ArrayList<>();
        colunas.get(0).fieldNames().forEachRemaining(campos::add);
        assertThat(campos).containsExactlyInAnyOrder("id", "chave", "rotulo", "tipo", "opcoes", "ordem", "obrigatoria",
                "pesquisavel", "visivelParaIa", "largura", "ativa", "fixa", "origem", "versao");
    }

    @Test
    @DisplayName("colunas fixas: rotulo e largura mudam; tipo nao muda e nome/codigo nao desativam")
    void colunasFixas() {
        JsonNode nome = colunaPorChave("nome");
        JsonNode renomeada = esperar(chamar(HttpMethod.PUT, COLUNAS + "/" + id(nome), Map.of("versao",
                nome.path("versao").asInt(), "rotulo", "Produto", "largura", 320), admin()), HttpStatus.OK);
        assertThat(renomeada.path("rotulo").asText()).isEqualTo("Produto");

        esperarFalha(chamar(HttpMethod.PUT, COLUNAS + "/" + id(nome), Map.of("versao", renomeada.path("versao").asInt(),
                "tipo", "NUMERO"), admin()), HttpStatus.UNPROCESSABLE_ENTITY, "COLUNA_FIXA");
        esperarFalha(chamar(HttpMethod.POST, COLUNAS + "/" + id(colunaPorChave("codigo")) + "/desativar", null, admin()),
                HttpStatus.UNPROCESSABLE_ENTITY, "COLUNA_FIXA");
    }

    @Test
    @DisplayName("troca de tipo incompativel: 422 com a contagem; para TEXTO converte os valores e preserva o dado")
    void trocaDeTipo() {
        criar("A", null, Map.of("estoque", 10));
        criar("B", null, Map.of("estoque", 2.5));
        criarColuna(Map.of("rotulo", "Tamanho", "tipo", "TEXTO"));
        criar("C", null, Map.of("tamanho", "grande"));
        criar("D", null, Map.of("tamanho", "12"));
        JsonNode tamanho = colunaPorChave("tamanho");

        JsonNode recusa = esperar(chamar(HttpMethod.PUT, COLUNAS + "/" + id(tamanho), Map.of("versao",
                tamanho.path("versao").asInt(), "tipo", "NUMERO"), admin()), HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(recusa.path("codigo").asText()).isEqualTo("CATALOGO_TIPO_INCOMPATIVEL");
        assertThat(recusa.path("produtosQueImpedem").asLong()).isEqualTo(2);

        JsonNode estoque = colunaPorChave("estoque");
        JsonNode texto = esperar(chamar(HttpMethod.PUT, COLUNAS + "/" + id(estoque), Map.of("versao",
                estoque.path("versao").asInt(), "tipo", "TEXTO"), admin()), HttpStatus.OK);
        assertThat(texto.path("tipo").asText()).isEqualTo("TEXTO");
        assertThat(jdbc.queryForList("SELECT valores->>'estoque' FROM produto WHERE valores -> 'estoque' IS NOT NULL ORDER BY nome",
                String.class)).containsExactly("10", "2.5");
        assertThat(jdbc.queryForList("SELECT jsonb_typeof(valores->'estoque') FROM produto WHERE valores -> 'estoque' IS NOT NULL",
                String.class)).containsOnly("string");
    }

    @Test
    @DisplayName("lista: opcao em uso nao sai; obrigatoria com produtos vazios e recusada com a contagem")
    void opcoesEObrigatoria() {
        criarColuna(Map.of("rotulo", "Cor", "tipo", "LISTA", "opcoes", List.of("Azul", "Verde")));
        criar("Azul", null, Map.of("cor", "Azul"));
        criar("Sem cor", null, Map.of());
        JsonNode cor = colunaPorChave("cor");

        JsonNode emUso = esperar(chamar(HttpMethod.PUT, COLUNAS + "/" + id(cor), Map.of("versao", cor.path("versao").asInt(),
                "opcoes", List.of("Verde")), admin()), HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(emUso.path("codigo").asText()).isEqualTo("CATALOGO_OPCAO_EM_USO");
        assertThat(emUso.path("produtosQueImpedem").asLong()).isEqualTo(1);

        JsonNode vazios = esperar(chamar(HttpMethod.PUT, COLUNAS + "/" + id(cor), Map.of("versao", cor.path("versao").asInt(),
                "obrigatoria", true), admin()), HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(vazios.path("codigo").asText()).isEqualTo("CATALOGO_OBRIGATORIA_COM_VAZIOS");
        assertThat(vazios.path("produtosQueImpedem").asLong()).isEqualTo(1);

        JsonNode semAzul = esperar(chamar(HttpMethod.PUT, COLUNAS + "/" + id(cor), Map.of("versao", cor.path("versao").asInt(),
                "opcoes", List.of("Azul", "Amarelo")), admin()), HttpStatus.OK);
        assertThat(semAzul.path("opcoes").toString()).isEqualTo("[\"Azul\",\"Amarelo\"]");
    }

    @Test
    @DisplayName("limite de 50 colunas ativas: a 51a e recusada; desativar abre vaga; reativar respeita o limite")
    void limiteDeColunas() {
        for (int i = 6; i <= 50; i++) {
            criarColuna(Map.of("rotulo", "Extra " + i, "tipo", "TEXTO"));
        }
        JsonNode recusa = esperar(chamar(HttpMethod.POST, COLUNAS, Map.of("rotulo", "Excesso", "tipo", "TEXTO"), admin()),
                HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(recusa.path("codigo").asText()).isEqualTo("CATALOGO_LIMITE_DE_COLUNAS");
        assertThat(recusa.path("limite").asInt()).isEqualTo(50);

        UUID extra = id(colunaPorChave("extra_6"));
        esperar(chamar(HttpMethod.POST, COLUNAS + "/" + extra + "/desativar", null, admin()), HttpStatus.OK);
        criarColuna(Map.of("rotulo", "Agora cabe", "tipo", "TEXTO"));
        esperarFalha(chamar(HttpMethod.POST, COLUNAS + "/" + extra + "/reativar", null, admin()),
                HttpStatus.UNPROCESSABLE_ENTITY, "LIMITE_DE_COLUNAS");
    }

    @Test
    @DisplayName("desativar preserva os valores no produto; reativar devolve a coluna com os mesmos valores")
    void desativarPreservaValores() {
        criarColuna(Map.of("rotulo", "Voltagem", "tipo", "LISTA", "opcoes", List.of("110V", "220V")));
        UUID produto = id(criar("Secador", null, Map.of("voltagem", "220V")));
        UUID voltagem = id(colunaPorChave("voltagem"));

        JsonNode desativada = esperar(chamar(HttpMethod.POST, COLUNAS + "/" + voltagem + "/desativar", null, admin()),
                HttpStatus.OK);
        assertThat(desativada.path("ativa").asBoolean()).isFalse();
        JsonNode visto = esperar(chamar(HttpMethod.GET, PRODUTOS + "/" + produto, null, admin()), HttpStatus.OK);
        assertThat(visto.path("valores").has("voltagem")).isFalse();
        assertThat(jdbc.queryForObject("SELECT valores->>'voltagem' FROM produto WHERE id = ?", String.class, produto))
                .isEqualTo("220V");

        esperar(chamar(HttpMethod.PUT, PRODUTOS + "/" + produto, Map.of("versao", 0, "nome", "Secador 2",
                "valores", Map.of()), admin()), HttpStatus.OK);
        esperar(chamar(HttpMethod.POST, COLUNAS + "/" + voltagem + "/reativar", null, admin()), HttpStatus.OK);
        visto = esperar(chamar(HttpMethod.GET, PRODUTOS + "/" + produto, null, admin()), HttpStatus.OK);
        assertThat(visto.path("valores").path("voltagem").asText()).isEqualTo("220V");
    }

    @Test
    @DisplayName("reordenar: exige exatamente as colunas ativas e grava a nova ordem")
    void reordenar() {
        List<String> ids = new ArrayList<>();
        esperar(chamar(HttpMethod.GET, COLUNAS, null, admin()), HttpStatus.OK).forEach(c -> ids.add(c.path("id").asText()));
        List<String> invertida = new ArrayList<>(ids.reversed());

        JsonNode reordenadas = esperar(chamar(HttpMethod.PUT, COLUNAS + "/ordem", Map.of("ids", invertida), admin()),
                HttpStatus.OK);
        assertThat(reordenadas.findValuesAsText("chave")).containsExactly("estoque", "descricao", "preco", "codigo", "nome");
        esperarFalha(chamar(HttpMethod.PUT, COLUNAS + "/ordem", Map.of("ids", invertida.subList(0, 3)), admin()),
                HttpStatus.BAD_REQUEST, "ENTRADA_INVALIDA");
    }

    @Test
    @DisplayName("coluna passa a ser pesquisavel: a reindexacao em lotes torna o valor buscavel")
    void pesquisavelReindexa() {
        criarColuna(Map.of("rotulo", "Fabricante", "tipo", "TEXTO"));
        criar("Chave de fenda", null, Map.of("fabricante", "Tramontina"));
        assertThat(esperar(chamar(HttpMethod.GET, PRODUTOS + "?q=tramontina", null, admin()), HttpStatus.OK)
                .path("itens")).isEmpty();
        JsonNode fabricante = colunaPorChave("fabricante");

        esperar(chamar(HttpMethod.PUT, COLUNAS + "/" + id(fabricante), Map.of("versao", fabricante.path("versao").asInt(),
                "pesquisavel", true), admin()), HttpStatus.OK);
        int reindexados = ContextoDeServico.buscarComo("teste-reindexacao", reindexar::executar);

        assertThat(reindexados).isEqualTo(1);
        assertThat(esperar(chamar(HttpMethod.GET, PRODUTOS + "?q=tramontina", null, admin()), HttpStatus.OK)
                .path("itens")).hasSize(1);
        assertThat(ContextoDeServico.buscarComo("teste-reindexacao", reindexar::executar)).isZero();
    }

    @Test
    @DisplayName("versao antiga da coluna: 409 com a coluna atual")
    void conflitoDeVersao() {
        JsonNode preco = colunaPorChave("preco");
        int versao = preco.path("versao").asInt();
        esperar(chamar(HttpMethod.PUT, COLUNAS + "/" + id(preco), Map.of("versao", versao, "rotulo", "Valor"), admin()),
                HttpStatus.OK);

        JsonNode conflito = esperar(chamar(HttpMethod.PUT, COLUNAS + "/" + id(preco), Map.of("versao", versao,
                "rotulo", "Outro"), admin()), HttpStatus.CONFLICT);
        assertThat(conflito.path("atual").path("rotulo").asText()).isEqualTo("Valor");
    }
}
