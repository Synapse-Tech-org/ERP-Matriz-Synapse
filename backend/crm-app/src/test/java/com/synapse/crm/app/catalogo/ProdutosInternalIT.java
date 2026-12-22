package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.synapse.crm.catalogo.application.fonte.FonteManual;
import com.synapse.crm.catalogo.domain.PaginaDaFonte;
import com.synapse.crm.catalogo.domain.ProdutoDaFonte;

/** Contrato interno da IA (desenho, secao 4): busca ranqueada e sincronizacao incremental com ETag. */
class ProdutosInternalIT extends CatalogoDeProdutosITBase {

    @Autowired private FonteManual fonteManual;

    @Test
    @DisplayName("busca: relevancia (todos os termos primeiro), so ativos, so colunas visiveis para a IA e limite")
    void busca() {
        criar("Furadeira de Impacto 500W", "FUR-IMP", Map.of("preco", 299.90, "descricao", "Mandril 13 mm"));
        criar("Furadeira Simples", null, Map.of("preco", 150));
        criar("Broca de impacto", null, Map.of());
        criar("Martelo", null, Map.of());
        UUID inativa = id(criar("Furadeira de Impacto antiga", null, Map.of()));
        esperar(chamar(HttpMethod.PATCH, PRODUTOS + "/" + inativa + "/ativo", Map.of("ativo", false, "versao", 0), admin()),
                HttpStatus.OK);
        jdbc.update("UPDATE produto_coluna SET visivel_para_ia = FALSE WHERE chave = 'preco'");

        JsonNode resultado = esperar(interno(INTERNO + "/busca?q=quero uma furadeira de impacto", null),
                HttpStatus.OK);

        List<String> nomes = resultado.path("itens").findValuesAsText("nome");
        assertThat(nomes.getFirst()).isEqualTo("Furadeira de Impacto 500W");
        assertThat(nomes).contains("Furadeira Simples", "Broca de impacto")
                .doesNotContain("Martelo", "Furadeira de Impacto antiga");
        JsonNode primeiro = resultado.path("itens").get(0);
        assertThat(primeiro.path("valores").has("preco")).isFalse();
        assertThat(primeiro.path("valores").path("descricao").asText()).isEqualTo("Mandril 13 mm");
        assertThat(primeiro.path("relevancia").asDouble())
                .isGreaterThan(resultado.path("itens").get(1).path("relevancia").asDouble());
        assertThat(resultado.path("colunas").findValuesAsText("chave")).contains("descricao").doesNotContain("preco");
        assertThat(resultado.path("versaoCatalogo").asText()).startsWith("W/\"");

        assertThat(esperar(interno(INTERNO + "/busca?q=furadeira&limite=1", null), HttpStatus.OK).path("itens")).hasSize(1);
        assertThat(esperar(interno(INTERNO + "/busca?q=fur-imp", null), HttpStatus.OK).path("itens").get(0)
                .path("codigo").asText()).isEqualTo("FUR-IMP");
        esperarFalha(interno(INTERNO + "/busca?q=furadeira&limite=21", null), HttpStatus.BAD_REQUEST, "ENTRADA_INVALIDA");
        esperarFalha(interno(INTERNO + "/busca", null), HttpStatus.BAD_REQUEST, "ENTRADA_INVALIDA");
    }

    @Test
    @DisplayName("ativos: retrato paginado so com ativos; incremental traz alterados e lapides de desativados/excluidos")
    void sincronizacao() {
        UUID a = id(criar("A", null, Map.of()));
        UUID b = id(criar("B", null, Map.of()));
        criar("C", null, Map.of());
        UUID inativo = id(criar("D", null, Map.of()));
        esperar(chamar(HttpMethod.PATCH, PRODUTOS + "/" + inativo + "/ativo", Map.of("ativo", false, "versao", 0), admin()),
                HttpStatus.OK);

        JsonNode pagina1 = esperar(interno(INTERNO + "/ativos?limite=2", null), HttpStatus.OK);
        assertThat(pagina1.path("itens")).hasSize(2);
        assertThat(pagina1.path("fim").asBoolean()).isFalse();
        JsonNode pagina2 = esperar(interno(INTERNO + "/ativos?limite=2&desde=" + pagina1.path("proximo").asText(), null),
                HttpStatus.OK);
        assertThat(pagina2.path("itens")).hasSize(1);
        assertThat(pagina2.path("fim").asBoolean()).isTrue();
        List<String> retrato = new ArrayList<>(pagina1.path("itens").findValuesAsText("nome"));
        retrato.addAll(pagina2.path("itens").findValuesAsText("nome"));
        assertThat(retrato).containsExactlyInAnyOrder("A", "B", "C");
        String desde = pagina2.path("proximo").asText();

        esperar(chamar(HttpMethod.PATCH, PRODUTOS + "/" + a + "/ativo", Map.of("ativo", false, "versao", 0), admin()),
                HttpStatus.OK);
        esperar(chamar(HttpMethod.DELETE, PRODUTOS + "/" + b, null, admin()), HttpStatus.NO_CONTENT);
        criar("E", null, Map.of());

        JsonNode incremental = esperar(interno(INTERNO + "/ativos?desde=" + desde, null), HttpStatus.OK);
        Map<String, JsonNode> porId = new java.util.HashMap<>();
        incremental.path("itens").forEach(i -> porId.put(i.path("id").asText(), i));
        assertThat(porId.get(a.toString()).path("removido").asBoolean()).isTrue();
        assertThat(porId.get(a.toString()).has("nome")).isFalse();
        assertThat(porId.get(b.toString()).path("removido").asBoolean()).isTrue();
        assertThat(incremental.path("itens").findValuesAsText("nome")).contains("E");
        assertThat(incremental.path("fim").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("ETag: mesma pergunta sem mudanca e 304; qualquer alteracao muda o ETag")
    void etag() {
        criar("A", null, Map.of());
        ResponseEntity<String> primeira = interno(INTERNO + "/ativos", null);
        String etag = primeira.getHeaders().getETag();
        assertThat(etag).startsWith("W/\"");

        HttpHeaders seNaoMudou = new HttpHeaders();
        seNaoMudou.setIfNoneMatch(etag);
        ResponseEntity<String> igual = interno(INTERNO + "/ativos", seNaoMudou);
        assertThat(igual.getStatusCode()).isEqualTo(HttpStatus.NOT_MODIFIED);
        assertThat(igual.getBody()).isNull();

        criar("B", null, Map.of());
        ResponseEntity<String> mudou = interno(INTERNO + "/ativos", seNaoMudou);
        assertThat(mudou.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(mudou.getHeaders().getETag()).isNotEqualTo(etag);
    }

    @Test
    @DisplayName("seguranca: sem X-Synapse-Token 401; token errado 401; flag desligada 404 no interno")
    void seguranca() {
        assertThat(http.getForEntity(INTERNO + "/busca?q=x", String.class).getStatusCode())
                .isEqualTo(HttpStatus.UNAUTHORIZED);
        HttpHeaders errado = new HttpHeaders();
        errado.set("X-Synapse-Token", "outro");
        assertThat(http.exchange(INTERNO + "/ativos", HttpMethod.GET, new org.springframework.http.HttpEntity<>(errado),
                String.class).getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);

        flag(false);
        esperarFalha(interno(INTERNO + "/busca?q=x", null), HttpStatus.NOT_FOUND, "CATALOGO_DESLIGADO");
        esperarFalha(interno(INTERNO + "/ativos", null), HttpStatus.NOT_FOUND, "CATALOGO_DESLIGADO");
    }

    @Test
    @DisplayName("FonteManual cumpre o contrato da porta: paginas por cursor opaco, inativo/excluido como ativo=false")
    void fonteManual() {
        Instant antes = Instant.now().minusSeconds(5);
        UUID a = id(criar("A", "A-1", Map.of("estoque", 1)));
        criar("B", null, Map.of());
        UUID c = id(criar("C", null, Map.of()));
        esperar(chamar(HttpMethod.DELETE, PRODUTOS + "/" + c, null, admin()), HttpStatus.NO_CONTENT);

        List<ProdutoDaFonte> lidos = new ArrayList<>();
        String cursor = null;
        do {
            PaginaDaFonte pagina = fonteManual.listarAlterados(antes, cursor, 2);
            lidos.addAll(pagina.itens());
            cursor = pagina.proximoCursor();
        } while (cursor != null);

        assertThat(lidos).extracting(ProdutoDaFonte::nome).containsExactlyInAnyOrder("A", "B", "C");
        assertThat(lidos).filteredOn(p -> p.nome().equals("C")).extracting(ProdutoDaFonte::ativo).containsExactly(false);
        assertThat(fonteManual.buscar(a.toString())).get().extracting(ProdutoDaFonte::codigo).isEqualTo("A-1");
        assertThat(fonteManual.buscar("nao-e-uuid")).isEmpty();
        assertThat(fonteManual.tipo()).isEqualTo("MANUAL");
    }
}
