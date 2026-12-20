package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.bind.BindException;
import org.springframework.boot.context.properties.bind.Binder;
import org.springframework.boot.context.properties.bind.PropertySourcesPlaceholdersResolver;
import org.springframework.boot.context.properties.source.ConfigurationPropertySources;
import org.springframework.boot.context.properties.source.MapConfigurationPropertySource;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.env.PropertySource;
import org.springframework.core.io.ClassPathResource;
import org.springframework.util.unit.DataSize;

import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.ProtecoesDoCatalogo;

/** O {@code application.yml} entrega exatamente os limites da secao 8 do desenho E258. */
class LimitesDoCatalogoTest {

    @Test
    @DisplayName("o application.yml carrega os limites da secao 8")
    void limitesDoYaml() throws Exception {
        List<PropertySource<?>> documentos =
                new YamlPropertySourceLoader().load("application.yml", new ClassPathResource("application.yml"));
        PropertySource<?> padrao = documentos.get(0);
        Binder binder = new Binder(ConfigurationPropertySources.from(padrao),
                new PropertySourcesPlaceholdersResolver(List.of(padrao)));

        LimitesDoCatalogo limites = binder.bind("synapse.catalogo", LimitesDoCatalogo.class).get();

        assertThat(limites.colunasAtivas()).isEqualTo(50);
        assertThat(limites.lista()).isEqualTo(new LimitesDoCatalogo.Faixa(50, 100));
        assertThat(limites.buscaIa()).isEqualTo(new LimitesDoCatalogo.Faixa(10, 20));
        assertThat(limites.sincronizacao()).isEqualTo(new LimitesDoCatalogo.Faixa(500, 1000));
        assertThat(limites.acaoEmMassaSincrona()).isEqualTo(500);
        assertThat(limites.importacao()).isEqualTo(new LimitesDoCatalogo.Importacao(
                DataSize.ofMegabytes(20), 50_000, 200, DataSize.ofMegabytes(200), 500));
        assertThat(limites.foto().tamanhoMaximo().toBytes()).isEqualTo(5_242_880L);
        assertThat(limites.foto().tipos()).containsExactly("image/jpeg", "image/png", "image/webp");
        assertThat(limites.foto().pixels()).isEqualTo(40_000_000L);
        assertThat(limites.foto().lado()).isEqualTo(10_000);
        assertThat(limites.urlDeLeitura()).isEqualTo(new LimitesDoCatalogo.UrlDeLeitura(
                Duration.ofMinutes(5), Duration.ofHours(1), Duration.ofMinutes(5)));
        assertThat(limites.politicaDeEnvio()).isEqualTo(Duration.ofMinutes(5));
        assertThat(limites.lista().aceita(100)).isTrue();
        assertThat(limites.lista().aceita(101)).isFalse();
        assertThat(limites.lista().aceita(0)).isFalse();

        ProtecoesDoCatalogo protecoes = binder.bind("synapse.catalogo.protecoes", ProtecoesDoCatalogo.class).get();
        assertThat(protecoes).isEqualTo(new ProtecoesDoCatalogo(1, 5, 5, Duration.ofHours(24), Duration.ofDays(30), 2,
                600_000L));
    }

    @Test
    @DisplayName("protecao com teto zero derruba o bind: teto desligado seria protecao que nao protege")
    void protecaoComTetoZero() {
        assertThatThrownBy(() -> new ProtecoesDoCatalogo(0, 5, 5, Duration.ofHours(24), Duration.ofDays(30), 2, 1L))
                .hasMessageContaining("exportacoes-em-andamento-por-usuario");
    }

    @Test
    @DisplayName("bloco faltando derruba o bind (e o boot): limite nao tem padrao escondido em Java")
    void blocoFaltando() {
        Binder binder = new Binder(new MapConfigurationPropertySource(Map.of(
                "synapse.catalogo.colunas-ativas", "50",
                "synapse.catalogo.acao-em-massa-sincrona", "500")));

        assertThatThrownBy(() -> binder.bind("synapse.catalogo", LimitesDoCatalogo.class))
                .isInstanceOf(BindException.class)
                .rootCause().hasMessageContaining("synapse.catalogo.lista");
    }

    @Test
    @DisplayName("faixa com maximo menor que o padrao e recusada")
    void faixaIncoerente() {
        assertThatThrownBy(() -> new LimitesDoCatalogo.Faixa(50, 10)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new LimitesDoCatalogo.Faixa(0, 10)).isInstanceOf(IllegalStateException.class);
    }
}
