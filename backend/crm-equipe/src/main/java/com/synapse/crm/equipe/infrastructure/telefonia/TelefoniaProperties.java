package com.synapse.crm.equipe.infrastructure.telefonia;

import java.net.URI;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Configuracao da telefonia (E239). Tudo opcional: ausente ou invalida, os endpoints respondem 503
 * {@code TELEFONIA_NAO_CONFIGURADA} e o boot segue normal. Token e senha nunca aparecem no {@link #toString()}.
 */
@ConfigurationProperties("synapse.telefonia")
record TelefoniaProperties(
        @DefaultValue("") String fspbxUrlBase,
        @DefaultValue("") String fspbxDomainUuid,
        @DefaultValue("") String fspbxToken,
        @DefaultValue("") String sipWssUrl,
        @DefaultValue("") String sipDominio,
        @DefaultValue("") String iceServers,
        @DefaultValue("RFC2833") String sipDtmf,
        @DefaultValue("") String discagemPrefixo,
        @DefaultValue("3s") Duration timeoutConexao,
        @DefaultValue("8s") Duration timeoutConsulta,
        @DefaultValue("262144") int maxRespostaBytes,
        @DefaultValue("20") int maxPaginas,
        @DefaultValue("4") int concorrencia,
        @DefaultValue("10") int credenciaisPorMinuto,
        @DefaultValue("5") int circuitoMinimo,
        @DefaultValue("50") float circuitoLimiar,
        @DefaultValue("30s") Duration circuitoEspera) {

    /** URL, domain_uuid, token e limites validos. Nao toca a rede. */
    boolean apiConfigurada() {
        return urlBase().isPresent() && dominio().isPresent() && tokenValido()
                && positiva(timeoutConexao) && positiva(timeoutConsulta) && positiva(circuitoEspera)
                && maxRespostaBytes > 0 && maxPaginas > 0 && concorrencia > 0 && circuitoMinimo > 0
                && circuitoLimiar > 0 && circuitoLimiar <= 100;
    }

    /**
     * Raiz do portal (a API fica em {@code /api/v1}). So https; http apenas em loopback, para teste local.
     * Sem usuario, query, fragmento ou caminho: nada que vaze ou desvie a requisicao.
     */
    Optional<URI> urlBase() {
        if (fspbxUrlBase == null || fspbxUrlBase.isBlank()) return Optional.empty();
        try {
            URI uri = URI.create(fspbxUrlBase.strip().replaceAll("/+$", ""));
            boolean seguro = "https".equals(uri.getScheme())
                    || ("http".equals(uri.getScheme()) && ("127.0.0.1".equals(uri.getHost()) || "localhost".equals(uri.getHost())));
            boolean limpa = uri.getHost() != null && uri.getRawUserInfo() == null && uri.getRawQuery() == null
                    && uri.getRawFragment() == null && (uri.getRawPath() == null || uri.getRawPath().isEmpty());
            return seguro && limpa ? Optional.of(uri) : Optional.empty();
        } catch (IllegalArgumentException invalida) {
            return Optional.empty();
        }
    }

    Optional<UUID> dominio() {
        if (fspbxDomainUuid == null || fspbxDomainUuid.isBlank()) return Optional.empty();
        try {
            return Optional.of(UUID.fromString(fspbxDomainUuid.strip()));
        } catch (IllegalArgumentException invalido) {
            return Optional.empty();
        }
    }

    private boolean tokenValido() {
        return fspbxToken != null && !fspbxToken.isBlank()
                && fspbxToken.strip().chars().noneMatch(c -> c <= 32 || c >= 127);
    }

    private static boolean positiva(Duration duracao) {
        return duracao != null && duracao.isPositive();
    }

    @Override
    public String toString() {
        return "TelefoniaProperties[apiConfigurada=" + apiConfigurada() + ", segredos=REDACTED]";
    }
}
