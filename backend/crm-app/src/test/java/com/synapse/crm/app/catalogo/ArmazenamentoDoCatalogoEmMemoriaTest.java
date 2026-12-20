package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;

/** O fake cumpre o contrato da porta — senao os ITs das frentes testariam um storage que nao existe. */
class ArmazenamentoDoCatalogoEmMemoriaTest {

    private static final Instant AGORA = Instant.parse("2026-12-19T12:00:00Z");
    private final ArmazenamentoDoCatalogoEmMemoria storage =
            new ArmazenamentoDoCatalogoEmMemoria(Clock.fixed(AGORA, ZoneOffset.UTC));

    @Test
    @DisplayName("salva, abre, mede e remove; remover de novo nao e erro")
    void cicloDeVida() throws Exception {
        byte[] bytes = "planilha".getBytes(StandardCharsets.UTF_8);
        storage.salvar(new ByteArrayInputStream(bytes), bytes.length, "importacoes/1/arquivo", "text/csv");

        try (InputStream lido = storage.abrir("importacoes/1/arquivo")) {
            assertThat(lido.readAllBytes()).isEqualTo(bytes);
        }
        assertThat(storage.tamanho("importacoes/1/arquivo")).contains((long) bytes.length);
        assertThat(storage.conteudo("importacoes/1/arquivo")).hasValueSatisfying(
                o -> assertThat(o.contentType()).isEqualTo("text/csv"));

        storage.remover("importacoes/1/arquivo");
        assertThatCode(() -> storage.remover("importacoes/1/arquivo")).doesNotThrowAnyException();
        assertThat(storage.tamanho("importacoes/1/arquivo")).isEmpty();
    }

    @Test
    @DisplayName("abrir objeto inexistente e NAO_ENCONTRADO; tamanho diferente do declarado e recusado")
    void negativos() {
        assertThatThrownBy(() -> storage.abrir("nao/existe")).isInstanceOfSatisfying(FalhaDoCatalogo.class,
                f -> assertThat(f.motivo()).isEqualTo(Motivo.NAO_ENCONTRADO));
        assertThatThrownBy(() -> storage.salvar(new ByteArrayInputStream(new byte[3]), 4, "x", "image/png"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(storage.chaves()).isEmpty();
    }

    @Test
    @DisplayName("fora do ar: toda operacao lanca STORAGE_INDISPONIVEL ate voltar")
    void indisponivel() {
        storage.indisponivel(true);

        assertThatThrownBy(() -> storage.tamanho("x")).isInstanceOfSatisfying(FalhaDoCatalogo.class,
                f -> assertThat(f.motivo()).isEqualTo(Motivo.STORAGE_INDISPONIVEL));
        assertThatThrownBy(() -> storage.politicaDeEnvio("x", "image/png", 10, Duration.ofMinutes(10)))
                .isInstanceOf(FalhaDoCatalogo.class);

        storage.limpar();
        assertThat(storage.tamanho("x")).isEmpty();
    }

    @Test
    @DisplayName("URL de leitura e politica de envio expiram pela validade pedida")
    void urlsEPolitica() {
        var url = storage.urlDeLeitura("exportacoes/1.csv", Duration.ofMinutes(5), Optional.of("produtos.csv"));
        var politica = storage.politicaDeEnvio("produtos/p/i/original", "image/webp", 5_242_880, Duration.ofMinutes(10));

        assertThat(url.getHost()).isEqualTo(ArmazenamentoDoCatalogoEmMemoria.HOST);
        assertThat(url.getQuery()).contains("expira=" + AGORA.plusSeconds(300).getEpochSecond(), "download=produtos.csv");
        assertThat(politica.expiraEm()).isEqualTo(AGORA.plus(Duration.ofMinutes(10)));
        assertThat(politica.campos()).containsEntry("key", "produtos/p/i/original")
                .containsEntry("Content-Type", "image/webp");
    }
}
