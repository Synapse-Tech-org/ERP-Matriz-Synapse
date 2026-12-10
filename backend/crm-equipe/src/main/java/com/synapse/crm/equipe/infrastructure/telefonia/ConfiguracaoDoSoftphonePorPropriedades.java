package com.synapse.crm.equipe.infrastructure.telefonia;

import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Optional;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

import com.synapse.crm.equipe.application.telefonia.ConfiguracaoDoSoftphone;
import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia;
import com.synapse.crm.equipe.application.telefonia.FalhaDaTelefonia.Motivo;

/**
 * Le e valida a parte do navegador. O valor de uma variavel invalida nunca vai para o log: so o nome dela.
 */
@Component
class ConfiguracaoDoSoftphonePorPropriedades implements ConfiguracaoDoSoftphone {

    private static final Logger log = LoggerFactory.getLogger(ConfiguracaoDoSoftphonePorPropriedades.class);
    /** Prefixo de saida: so digitos, curto. A regra real da central e confirmada pelo operador (runbook). */
    private static final String PREFIXO_VALIDO = "[0-9]{0,6}";

    private final TelefoniaProperties config;
    private final ObjectMapper json;

    ConfiguracaoDoSoftphonePorPropriedades(TelefoniaProperties config, ObjectMapper json) {
        this.config = config;
        this.json = json;
    }

    @Override
    public Parametros parametros() {
        String wss = wss().orElseThrow(() -> invalida("TELEFONIA_SIP_WSS_URL"));
        MetodoDtmf dtmf = dtmf().orElseThrow(() -> invalida("TELEFONIA_SIP_DTMF"));
        String prefixo = config.discagemPrefixo() == null ? "" : config.discagemPrefixo().strip();
        if (!prefixo.matches(PREFIXO_VALIDO)) throw invalida("TELEFONIA_DISCAGEM_PREFIXO");
        List<ServidorIce> ice = ice().orElseThrow(() -> invalida("TELEFONIA_ICE_SERVERS"));
        String dominio = config.sipDominio() == null ? "" : config.sipDominio().strip();
        return new Parametros(wss, dominio, ice, dtmf, prefixo);
    }

    @Override
    public int credenciaisPorMinuto() {
        return Math.max(1, config.credenciaisPorMinuto());
    }

    private Optional<String> wss() {
        String valor = config.sipWssUrl() == null ? "" : config.sipWssUrl().strip();
        if (valor.isEmpty()) return Optional.empty();
        try {
            URI uri = URI.create(valor);
            boolean valida = "wss".equals(uri.getScheme()) && uri.getHost() != null
                    && uri.getRawUserInfo() == null && uri.getRawQuery() == null && uri.getRawFragment() == null;
            return valida ? Optional.of(valor) : Optional.empty();
        } catch (IllegalArgumentException invalida) {
            return Optional.empty();
        }
    }

    private Optional<MetodoDtmf> dtmf() {
        String valor = config.sipDtmf() == null || config.sipDtmf().isBlank() ? "RFC2833" : config.sipDtmf().strip();
        try {
            return Optional.of(MetodoDtmf.valueOf(valor.toUpperCase(Locale.ROOT)));
        } catch (IllegalArgumentException desconhecido) {
            return Optional.empty();
        }
    }

    /** Vazio = sem servidor ICE. Senao, um array JSON de {urls, username?, credential?} (formato do navegador). */
    private Optional<List<ServidorIce>> ice() {
        String valor = config.iceServers() == null ? "" : config.iceServers().strip();
        if (valor.isEmpty()) return Optional.of(List.of());
        try {
            JsonNode lista = json.readTree(valor);
            if (lista == null || !lista.isArray()) return Optional.empty();
            List<ServidorIce> servidores = new ArrayList<>();
            for (JsonNode item : lista) {
                List<String> urls = urls(item.get("urls"));
                if (urls.isEmpty()) return Optional.empty();
                servidores.add(new ServidorIce(urls, textoOpcional(item, "username"), textoOpcional(item, "credential")));
            }
            return Optional.of(servidores);
        } catch (java.io.IOException | IllegalArgumentException invalido) {
            return Optional.empty();
        }
    }

    private static List<String> urls(JsonNode no) {
        List<String> urls = new ArrayList<>();
        if (no != null && no.isTextual()) urls.add(no.asText());
        if (no != null && no.isArray()) no.forEach(u -> urls.add(u.isTextual() ? u.asText() : ""));
        boolean validas = urls.stream().allMatch(u -> u.matches("(stun|stuns|turn|turns):[^\\s]+"));
        return validas ? urls : List.of();
    }

    private static String textoOpcional(JsonNode no, String campo) {
        JsonNode valor = no.get(campo);
        return valor != null && valor.isTextual() ? valor.asText() : null;
    }

    private static FalhaDaTelefonia invalida(String variavel) {
        log.warn("TELEFONIA_CONFIGURACAO_INVALIDA variavel={}", variavel);
        return new FalhaDaTelefonia(Motivo.TELEFONIA_NAO_CONFIGURADA);
    }
}
