package com.synapse.crm.catalogo.infrastructure.storage;

import java.time.Duration;
import java.util.Objects;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Storage privado do catalogo ({@code synapse.catalogo.storage.*}). No {@code application.yml} cada chave aponta
 * para as variaveis {@code MIDIA_S3_*} que a instancia ja tem: nenhuma variavel nova.
 *
 * @param endpoint por onde o backend fala com o storage (hostname interno do Docker)
 * @param urlPublica host embutido nas URLs assinadas e na politica de envio que vao para o navegador; vazio cai
 *     para {@code endpoint}
 * @param bucket {@code ${MIDIA_S3_BUCKET}-catalogo}, privado, criado sob demanda
 * @param regiao assinatura sem ida a rede para descobrir a regiao
 */
@ConfigurationProperties("synapse.catalogo.storage")
public record ArmazenamentoDoCatalogoProperties(
        String endpoint,
        String urlPublica,
        String bucket,
        String accessKey,
        String secretKey,
        String regiao,
        Duration timeoutConexao,
        Duration timeoutLeitura) {

    public ArmazenamentoDoCatalogoProperties {
        endpoint = exigir("endpoint", endpoint);
        urlPublica = urlPublica == null || urlPublica.isBlank() ? endpoint : urlPublica.strip();
        bucket = exigir("bucket", bucket);
        accessKey = exigir("access-key", accessKey);
        secretKey = exigir("secret-key", secretKey);
        regiao = exigir("regiao", regiao);
        Objects.requireNonNull(timeoutConexao, "synapse.catalogo.storage.timeout-conexao ausente");
        Objects.requireNonNull(timeoutLeitura, "synapse.catalogo.storage.timeout-leitura ausente");
    }

    private static String exigir(String nome, String valor) {
        if (valor == null || valor.isBlank()) {
            throw new IllegalStateException("synapse.catalogo.storage." + nome + " ausente no application.yml");
        }
        return valor.strip();
    }

    /** Sem segredo no {@code toString} (log de boot, falha de binding). */
    @Override
    public String toString() {
        return "ArmazenamentoDoCatalogoProperties[endpoint=" + endpoint + ", urlPublica=" + urlPublica + ", bucket="
                + bucket + ", regiao=" + regiao + "]";
    }
}
