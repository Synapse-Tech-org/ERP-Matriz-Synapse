package com.synapse.crm.catalogo.infrastructure.persistencia;

import java.util.List;
import java.util.Map;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;

/**
 * JSONB das tabelas do catalogo. Decimal sempre como {@code BigDecimal} na leitura: {@code 189.90} nao pode
 * virar {@code double} no caminho de volta para a planilha ou para a comparacao de "mudou?".
 */
final class JsonDoCatalogo {

    private static final TypeReference<Map<String, Object>> MAPA = new TypeReference<>() {};
    private static final TypeReference<List<String>> TEXTOS = new TypeReference<>() {};

    private final ObjectMapper escrita;
    private final ObjectReader leitura;

    JsonDoCatalogo(ObjectMapper mapper) {
        this.escrita = mapper;
        this.leitura = mapper.reader().with(DeserializationFeature.USE_BIG_DECIMAL_FOR_FLOATS);
    }

    String escrever(Object valor) {
        try {
            return escrita.writeValueAsString(valor);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("JSON do catalogo nao serializavel", e);
        }
    }

    Map<String, Object> mapa(String json) {
        return json == null ? Map.of() : ler(json, MAPA);
    }

    List<String> textos(String json) {
        return json == null ? List.of() : ler(json, TEXTOS);
    }

    <T> T ler(String json, TypeReference<T> tipo) {
        try {
            return leitura.forType(tipo).readValue(json);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("JSON do catalogo invalido no banco", e);
        }
    }
}
