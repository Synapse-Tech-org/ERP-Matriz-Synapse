package com.synapse.crm.catalogo.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** Contrato dos tipos da porta do ERP (desenho, secao 6). */
class FonteDeProdutosTest {

    private static final Instant AGORA = Instant.parse("2026-12-19T12:00:00Z");

    @Test
    @DisplayName("produto da fonte copia colecoes e descarta valor nulo")
    void produtoCopiaColecoes() {
        Map<String, Object> valores = new HashMap<>();
        valores.put("preco", 10);
        valores.put("estoque", null);
        List<URI> fotos = new ArrayList<>(List.of(URI.create("https://erp.exemplo/f.jpg")));

        ProdutoDaFonte produto = new ProdutoDaFonte("E-1", "Vidro", null, valores, true, fotos, AGORA);
        valores.put("cor", "Azul");
        fotos.clear();

        assertThat(produto.valores()).containsOnlyKeys("preco");
        assertThat(produto.fotos()).hasSize(1);
        assertThat(new ProdutoDaFonte("E-2", "X", null, null, false, null, AGORA).valores()).isEmpty();
    }

    @Test
    @DisplayName("produto da fonte exige codigo externo (ate 120), nome e data de alteracao")
    void produtoRecusaIncompleto() {
        assertThatThrownBy(() -> new ProdutoDaFonte(" ", "Vidro", null, Map.of(), true, List.of(), AGORA))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ProdutoDaFonte("x".repeat(121), "Vidro", null, Map.of(), true, List.of(), AGORA))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ProdutoDaFonte("E-1", "", null, Map.of(), true, List.of(), AGORA))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new ProdutoDaFonte("E-1", "Vidro", null, Map.of(), true, List.of(), null))
                .isInstanceOf(NullPointerException.class);
    }

    @Test
    @DisplayName("pagina sem cursor e a ultima; cursor em branco e recusado")
    void pagina() {
        assertThat(PaginaDaFonte.ultima(List.of()).fim()).isTrue();
        PaginaDaFonte meio = new PaginaDaFonte(List.of(), "abc");
        assertThat(meio.fim()).isFalse();
        assertThat(meio.proximo()).contains("abc");
        assertThat(new PaginaDaFonte(null, null).itens()).isEmpty();
        assertThatThrownBy(() -> new PaginaDaFonte(List.of(), " ")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("uma fonte em memoria cumpre a porta: pagina por cursor e busca por codigo externo")
    void fonteEmMemoria() {
        List<ProdutoDaFonte> todos = List.of(
                new ProdutoDaFonte("A", "Um", null, Map.of(), true, List.of(), AGORA),
                new ProdutoDaFonte("B", "Dois", null, Map.of(), true, List.of(), AGORA),
                new ProdutoDaFonte("C", "Tres", null, Map.of(), false, List.of(), AGORA));
        FonteDeProdutos fonte = new FonteDeProdutos() {
            @Override
            public String tipo() {
                return "ERP_TESTE";
            }

            @Override
            public PaginaDaFonte listarAlterados(Instant desde, String cursor, int limite) {
                int inicio = cursor == null ? 0 : Integer.parseInt(cursor);
                int fim = Math.min(inicio + limite, todos.size());
                return new PaginaDaFonte(todos.subList(inicio, fim), fim < todos.size() ? String.valueOf(fim) : null);
            }

            @Override
            public java.util.Optional<ProdutoDaFonte> buscar(String codigoExterno) {
                return todos.stream().filter(p -> p.codigoExterno().equals(codigoExterno)).findFirst();
            }
        };

        List<String> lidos = new ArrayList<>();
        String cursor = null;
        PaginaDaFonte pagina;
        do {
            pagina = fonte.listarAlterados(AGORA, cursor, 2);
            pagina.itens().forEach(p -> lidos.add(p.codigoExterno()));
            cursor = pagina.proximoCursor();
        } while (!pagina.fim());

        assertThat(lidos).containsExactly("A", "B", "C");
        assertThat(fonte.buscar("C")).hasValueSatisfying(p -> assertThat(p.ativo()).isFalse());
        assertThat(fonte.buscar("Z")).isEmpty();
    }
}
