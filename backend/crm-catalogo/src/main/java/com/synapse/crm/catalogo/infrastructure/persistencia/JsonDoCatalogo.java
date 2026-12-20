package com.synapse.crm.catalogo.infrastructure.persistencia;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

/**
 * JSONB do catalogo ↔ Java. Numero com casas decimais vira {@link java.math.BigDecimal} (nunca {@code double}):
 * {@code 189.90} de uma coluna MOEDA nao pode virar {@code 189.89999}.
 */
@Component
class JsonDoCatalogo {

    private static final TypeReference<LinkedHashMap<String, Object>> MAPA = new TypeReference<>() {};
    private static final TypeReference<List<String>> TEXTOS = new TypeReference<>() {};

    private final ObjectMapper mapeador;

    JsonDoCatalogo(ObjectMapper mapeador) {
        this.mapeador = mapeador.copy().enable(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS);
    }

    String escrever(Object valor) {
        try {
            return mapeador.writeValueAsString(valor);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("valor do catalogo nao serializavel: " + e.getOriginalMessage(), e);
        }
    }

    Map<String, Object> mapa(String json) {
        return json == null ? Map.of() : ler(json, MAPA);
    }

    List<String> textos(String json) {
        return json == null ? List.of() : ler(json, TEXTOS);
    }

    private <T> T ler(String json, TypeReference<T> tipo) {
        try {
            return mapeador.readValue(json, tipo);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("JSONB do catalogo ilegivel: " + e.getOriginalMessage(), e);
        }
    }
}
