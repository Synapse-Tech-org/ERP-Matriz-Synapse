package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;

/** Acoes em massa (desenho, secao 3.6): sincrona ate 500, job em lotes acima, com progresso. */
class AcoesEmMassaIT extends CatalogoDeProdutosITBase {

    private static final String ACOES = PRODUTOS + "/acoes";

    @Autowired private AgendadorDoCatalogoDeProdutos agendador;

    @Test
    @DisplayName("por ids: aplica na hora, conta so quem mudou e registra um evento por produto")
    void porIdsSincrona() {
        UUID a = id(criar("A", null, Map.of()));
        UUID b = id(criar("B", null, Map.of()));

        JsonNode resultado = esperar(chamar(HttpMethod.POST, ACOES, Map.of("acao", "DESATIVAR", "ids", List.of(a, b)),
                admin()), HttpStatus.OK);
        assertThat(resultado.path("afetados").asInt()).isEqualTo(2);
        JsonNode repetida = esperar(chamar(HttpMethod.POST, ACOES, Map.of("acao", "DESATIVAR", "ids", List.of(a, b)),
                admin()), HttpStatus.OK);
        assertThat(repetida.path("afetados").asInt()).isZero();

        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto WHERE NOT ativo", Long.class)).isEqualTo(2);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto_evento WHERE tipo = 'DESATIVADO'", Long.class))
                .isEqualTo(2);
        assertThat(esperar(chamar(HttpMethod.GET, PRODUTOS + "/contagem", null, admin()), HttpStatus.OK)
                .path("ativos").asLong()).isZero();
    }

    @Test
    @DisplayName("por filtro com ate 500 produtos: sincrona; ids e filtro juntos ou mais de 500 ids: 400")
    void porFiltroSincrona() {
        inserirDireto(30, "Lote");
        criar("Fora", null, Map.of());

        JsonNode resultado = esperar(chamar(HttpMethod.POST, ACOES, Map.of("acao", "EXCLUIR", "filtro",
                Map.of("q", "lote")), admin()), HttpStatus.OK);

        assertThat(resultado.path("afetados").asInt()).isEqualTo(30);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto WHERE excluido_em IS NULL", Long.class)).isEqualTo(1);
        esperarFalha(chamar(HttpMethod.POST, ACOES, Map.of("acao", "ATIVAR", "ids", List.of(UUID.randomUUID()),
                "filtro", Map.of()), admin()), HttpStatus.BAD_REQUEST, "ENTRADA_INVALIDA");
        List<UUID> demais = java.util.stream.Stream.generate(UUID::randomUUID).limit(501).toList();
        esperarFalha(chamar(HttpMethod.POST, ACOES, Map.of("acao", "ATIVAR", "ids", demais), admin()),
                HttpStatus.BAD_REQUEST, "ENTRADA_INVALIDA");
    }

    @Test
    @DisplayName("por filtro acima de 500: 202 PENDENTE; o job processa em lotes e o GET mostra o progresso ate CONCLUIDA")
    void porFiltroEmJob() {
        inserirDireto(2_300, "Massa");
        inserirDireto(5, "Outro");

        JsonNode agendada = esperar(chamar(HttpMethod.POST, ACOES, Map.of("acao", "DESATIVAR", "filtro",
                Map.of("q", "massa", "ativo", true)), admin()), HttpStatus.ACCEPTED);
        assertThat(agendada.path("status").asText()).isEqualTo("PENDENTE");
        assertThat(agendada.path("total").asLong()).isEqualTo(2_300);
        String progresso = ACOES + "/" + agendada.path("id").asText();

        JsonNode pendente = esperar(chamar(HttpMethod.GET, progresso, null, admin()), HttpStatus.OK);
        assertThat(pendente.path("status").asText()).isEqualTo("PENDENTE");
        assertThat(pendente.path("processadas").asInt()).isZero();

        agendador.processarAcoesEmMassa();
        JsonNode meio = esperar(chamar(HttpMethod.GET, progresso, null, admin()), HttpStatus.OK);
        assertThat(meio.path("status").asText()).isEqualTo("PROCESSANDO");
        assertThat(meio.path("processadas").asInt()).isEqualTo(1_000);

        agendador.processarAcoesEmMassa();
        agendador.processarAcoesEmMassa();
        JsonNode fim = esperar(chamar(HttpMethod.GET, progresso, null, admin()), HttpStatus.OK);
        assertThat(fim.path("status").asText()).isEqualTo("CONCLUIDA");
        assertThat(fim.path("processadas").asInt()).isEqualTo(2_300);
        assertThat(fim.path("total").asLong()).isEqualTo(2_300);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto WHERE NOT ativo", Long.class)).isEqualTo(2_300);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto_evento WHERE tipo = 'DESATIVADO'", Long.class))
                .isEqualTo(2_300);

        agendador.processarAcoesEmMassa();
        assertThat(esperar(chamar(HttpMethod.GET, progresso, null, admin()), HttpStatus.OK).path("status").asText())
                .isEqualTo("CONCLUIDA");
    }

    @Test
    @DisplayName("flag desligada: o job nao processa; religada, continua de onde parou")
    void jobRespeitaAFlag() {
        inserirDireto(600, "Flag");
        JsonNode agendada = esperar(chamar(HttpMethod.POST, ACOES, Map.of("acao", "EXCLUIR", "filtro", Map.of("q", "flag")),
                admin()), HttpStatus.ACCEPTED);

        flag(false);
        agendador.processarAcoesEmMassa();
        assertThat(jdbc.queryForObject("SELECT status FROM produto_acao_em_massa WHERE id = ?::uuid", String.class,
                agendada.path("id").asText())).isEqualTo("PENDENTE");

        flag(true);
        agendador.processarAcoesEmMassa();
        assertThat(esperar(chamar(HttpMethod.GET, ACOES + "/" + agendada.path("id").asText(), null, admin()),
                HttpStatus.OK).path("status").asText()).isEqualTo("CONCLUIDA");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto WHERE excluido_em IS NULL", Long.class)).isZero();
    }
}
