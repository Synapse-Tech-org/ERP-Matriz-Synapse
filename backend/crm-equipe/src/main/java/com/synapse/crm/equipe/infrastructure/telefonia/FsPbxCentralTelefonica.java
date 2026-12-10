package com.synapse.crm.equipe.infrastructure.telefonia;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.github.resilience4j.bulkhead.Bulkhead;
import io.github.resilience4j.bulkhead.BulkheadConfig;
import io.github.resilience4j.circuitbreaker.CallNotPermittedException;
import io.github.resilience4j.circuitbreaker.CircuitBreaker;
import io.github.resilience4j.circuitbreaker.CircuitBreakerConfig;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.synapse.crm.equipe.application.telefonia.CentralTelefonica;
import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia;
import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia.Motivo;
import com.synapse.crm.equipe.domain.telefonia.CredencialSip;
import com.synapse.crm.equipe.domain.telefonia.RamalDaCentral;

/**
 * ACL da FS PBX, API v1 (documentacao oficial em nemerald-voip/fspbx, documentation/docs/api/v1):
 *
 * <ul>
 *   <li>{@code list-extensions}: {@code GET /api/v1/domains/{domain_uuid}/extensions}, cursor
 *       {@code limit}/{@code starting_after} (max 100) e {@code has_more};
 *   <li>{@code retrieve-an-extension}: {@code GET .../extensions/{extension_uuid}};
 *   <li>{@code retrieve-sip-credentials}: {@code GET .../extensions/{extension_uuid}/sip-credentials}, que a doc
 *       manda tratar como segredo (nao logar, nao guardar em cache).
 * </ul>
 *
 * <p>Nunca usa {@code regenerate-sip-credentials}: o POST troca a senha e derruba os aparelhos do ramal.
 *
 * <p>Logs so com operacao, status HTTP e duracao. Nenhum corpo, header, URL com segredo ou causa bruta
 * atravessa esta fronteira: toda falha vira {@link FalhaDaTelefonia} com motivo.
 */
@Component
class FsPbxCentralTelefonica implements CentralTelefonica {

    private static final Logger log = LoggerFactory.getLogger(FsPbxCentralTelefonica.class);
    /** Maximo aceito por list-extensions, segundo a doc ("min 1, max 100"). */
    private static final int TAMANHO_DA_PAGINA = 100;
    private static final int TAMANHO_MAXIMO_DO_RAMAL = 32;

    private final TelefoniaProperties config;
    private final ObjectMapper json;
    private volatile Recursos recursos;

    private record Recursos(HttpClient http, Bulkhead isolamento, CircuitBreaker circuito) {}

    FsPbxCentralTelefonica(TelefoniaProperties config, ObjectMapper json) {
        this.config = config;
        this.json = json;
    }

    @Override
    public boolean configurada() {
        return config.apiConfigurada();
    }

    @Override
    public List<RamalDaCentral> listarRamais() {
        exigirConfigurada();
        List<RamalDaCentral> ramais = new ArrayList<>();
        int ignorados = 0;
        String cursor = null;
        for (int pagina = 0; pagina < config.maxPaginas(); pagina++) {
            String consulta = "?limit=" + TAMANHO_DA_PAGINA + (cursor == null ? "" : "&starting_after=" + cursor);
            JsonNode corpo = chamar("LISTAR_RAMAIS", caminhoDosRamais() + consulta);
            JsonNode dados = corpo.get("data");
            if (dados == null || !dados.isArray()) throw falha(Motivo.RESPOSTA_INVALIDA_DA_CENTRAL);
            String ultimo = null;
            for (JsonNode item : dados) {
                ultimo = texto(item, "extension_uuid");
                try {
                    ramais.add(ramalDe(item));
                } catch (FalhaDaTelefonia invalido) {
                    ignorados++;
                }
            }
            if (!corpo.path("has_more").asBoolean(false) || ultimo == null) {
                avisarIgnorados(ignorados);
                return List.copyOf(ramais);
            }
            if (ultimo.equals(cursor) || uuid(ultimo) == null) throw falha(Motivo.RESPOSTA_INVALIDA_DA_CENTRAL);
            cursor = ultimo;
        }
        log.warn("TELEFONIA_FSPBX operacao=LISTAR_RAMAIS paginas_esgotadas={}", config.maxPaginas());
        avisarIgnorados(ignorados);
        return List.copyOf(ramais);
    }

    @Override
    public RamalDaCentral ramal(UUID extensionUuid) {
        exigirConfigurada();
        RamalDaCentral ramal = ramalDe(chamar("CONSULTAR_RAMAL", caminhoDosRamais() + "/" + extensionUuid));
        if (!ramal.extensionUuid().equals(extensionUuid)) throw falha(Motivo.RESPOSTA_INVALIDA_DA_CENTRAL);
        return ramal;
    }

    @Override
    public CredencialSip credencialSip(UUID extensionUuid) {
        exigirConfigurada();
        JsonNode corpo = chamar("CREDENCIAL_SIP", caminhoDosRamais() + "/" + extensionUuid + "/sip-credentials");
        String devolvido = texto(corpo, "extension_uuid");
        if (devolvido != null && !extensionUuid.equals(uuid(devolvido))) throw falha(Motivo.RESPOSTA_INVALIDA_DA_CENTRAL);
        try {
            return new CredencialSip(texto(corpo, "extension"), texto(corpo, "password"), texto(corpo, "domain"));
        } catch (IllegalArgumentException incompleta) {
            throw falha(Motivo.RESPOSTA_INVALIDA_DA_CENTRAL);
        }
    }

    private RamalDaCentral ramalDe(JsonNode item) {
        UUID id = uuid(texto(item, "extension_uuid"));
        String numero = texto(item, "extension");
        if (id == null || numero == null || numero.isBlank() || numero.length() > TAMANHO_MAXIMO_DO_RAMAL) {
            throw falha(Motivo.RESPOSTA_INVALIDA_DA_CENTRAL);
        }
        return new RamalDaCentral(id, numero.strip(), texto(item, "name_formatted"),
                booleano(item, "enabled", false), booleano(item, "suspended", false));
    }

    private JsonNode chamar(String operacao, String caminho) {
        Recursos recurso = recursos();
        if (!recurso.isolamento().tryAcquirePermission()) throw falha(Motivo.CENTRAL_INDISPONIVEL);
        try {
            return recurso.circuito().executeSupplier(() -> requisitar(recurso.http(), operacao, caminho));
        } catch (CallNotPermittedException aberto) {
            throw falha(Motivo.CENTRAL_INDISPONIVEL);
        } catch (FalhaDaTelefonia falha) {
            throw falha;
        } catch (RuntimeException inesperado) {
            throw falha(Motivo.CENTRAL_INDISPONIVEL);
        } finally {
            recurso.isolamento().onComplete();
        }
    }

    private JsonNode requisitar(HttpClient http, String operacao, String caminho) {
        URI base = config.urlBase().orElseThrow(() -> falha(Motivo.TELEFONIA_NAO_CONFIGURADA));
        HttpRequest pedido = HttpRequest.newBuilder(URI.create(base + caminho))
                .timeout(config.timeoutConsulta())
                .header("Authorization", "Bearer " + config.fspbxToken().strip())
                .header("Accept", "application/json")
                .GET()
                .build();
        long inicio = System.nanoTime();
        int status = -1;
        var futuro = http.sendAsync(pedido, ignorada -> new CorpoHttpLimitado(config.maxRespostaBytes()));
        try {
            var resposta = futuro.get(Math.max(1, config.timeoutConsulta().toMillis()), TimeUnit.MILLISECONDS);
            status = resposta.statusCode();
            return interpretar(status, resposta.body());
        } catch (FalhaDaTelefonia falha) {
            throw falha;
        } catch (InterruptedException interrompido) {
            Thread.currentThread().interrupt();
            throw falha(Motivo.CENTRAL_INDISPONIVEL);
        } catch (Exception rede) {
            throw falha(Motivo.CENTRAL_INDISPONIVEL);
        } finally {
            futuro.cancel(true);
            log.info("TELEFONIA_FSPBX operacao={} http={} duracaoMs={}", operacao,
                    status < 0 ? "indisponivel" : status, TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - inicio));
        }
    }

    private JsonNode interpretar(int status, byte[] corpo) {
        if (status == 200) {
            JsonNode lido = ler(corpo);
            if (lido == null || !lido.isObject()) throw falha(Motivo.RESPOSTA_INVALIDA_DA_CENTRAL);
            return lido;
        }
        if (status == 401 || status == 403) throw falha(Motivo.CENTRAL_RECUSOU_ACESSO);
        if (status == 404) {
            // A doc distingue "Domain not found" (param domain_uuid) de ramal inexistente.
            JsonNode lido = ler(corpo);
            boolean dominio = lido != null && "domain_uuid".equals(lido.path("error").path("param").asText(null));
            throw falha(dominio ? Motivo.CENTRAL_RECUSOU_ACESSO : Motivo.RAMAL_NAO_ENCONTRADO_NA_CENTRAL);
        }
        if (status == 429 || status >= 500) throw falha(Motivo.CENTRAL_INDISPONIVEL);
        throw falha(Motivo.RESPOSTA_INVALIDA_DA_CENTRAL);
    }

    private JsonNode ler(byte[] corpo) {
        try {
            return json.reader()
                    .with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
                    .with(JsonParser.Feature.STRICT_DUPLICATE_DETECTION)
                    .readTree(corpo);
        } catch (java.io.IOException invalido) {
            return null;
        }
    }

    private synchronized Recursos recursos() {
        if (recursos != null) return recursos;
        HttpClient http = HttpClient.newBuilder()
                .connectTimeout(config.timeoutConexao())
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();
        Bulkhead isolamento = Bulkhead.of("telefonia-fspbx", BulkheadConfig.custom()
                .maxConcurrentCalls(config.concorrencia()).maxWaitDuration(Duration.ZERO).build());
        // Ramal inexistente e resposta de negocio, nao falha da central: nao abre o circuito.
        CircuitBreaker circuito = CircuitBreaker.of("telefonia-fspbx", CircuitBreakerConfig.custom()
                .slidingWindowSize(config.circuitoMinimo())
                .minimumNumberOfCalls(config.circuitoMinimo())
                .failureRateThreshold(config.circuitoLimiar())
                .waitDurationInOpenState(config.circuitoEspera())
                .ignoreException(erro -> erro instanceof FalhaDaTelefonia f
                        && f.motivo() == Motivo.RAMAL_NAO_ENCONTRADO_NA_CENTRAL)
                .build());
        recursos = new Recursos(http, isolamento, circuito);
        return recursos;
    }

    private String caminhoDosRamais() {
        UUID dominio = config.dominio().orElseThrow(() -> falha(Motivo.TELEFONIA_NAO_CONFIGURADA));
        return "/api/v1/domains/" + dominio + "/extensions";
    }

    private void exigirConfigurada() {
        if (!config.apiConfigurada()) throw falha(Motivo.TELEFONIA_NAO_CONFIGURADA);
    }

    private void avisarIgnorados(int ignorados) {
        if (ignorados > 0) {
            log.warn("TELEFONIA_FSPBX operacao=LISTAR_RAMAIS ramais_ignorados={}", ignorados);
        }
    }

    private static String texto(JsonNode no, String campo) {
        JsonNode valor = no == null ? null : no.get(campo);
        return valor != null && valor.isTextual() ? valor.asText() : null;
    }

    private static boolean booleano(JsonNode no, String campo, boolean padrao) {
        JsonNode valor = no.get(campo);
        if (valor == null || valor.isNull()) return padrao;
        if (valor.isBoolean()) return valor.asBoolean();
        if (valor.isTextual() && ("true".equals(valor.asText()) || "false".equals(valor.asText()))) {
            return Boolean.parseBoolean(valor.asText());
        }
        throw falha(Motivo.RESPOSTA_INVALIDA_DA_CENTRAL);
    }

    private static UUID uuid(String valor) {
        if (valor == null) return null;
        try {
            return UUID.fromString(valor);
        } catch (IllegalArgumentException invalido) {
            return null;
        }
    }

    private static FalhaDaTelefonia falha(Motivo motivo) {
        return new FalhaDaTelefonia(motivo);
    }
}
