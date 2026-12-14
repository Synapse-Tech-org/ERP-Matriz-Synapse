package com.synapse.crm.automacaoconfig.application;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Function;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.ObjectReader;
import org.springframework.stereotype.Component;

import com.synapse.crm.automacaoconfig.domain.ConfiguracaoAutomacaoInvalidaException;

@Component
public class ConteudoDoAgente {

    public static final String FAQ = "ia.faq";
    public static final String MENSAGENS = "automacao.mensagens_sistema";

    private final ObjectReader leitor;

    public ConteudoDoAgente(ObjectMapper mapper) {
        this.leitor = mapper.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
    }

    public List<ItemFaq> faqAtiva(String valor) {
        return ativos(valor, FAQ, item -> new ItemFaq(campo(item, "pergunta", FAQ), campo(item, "resposta", FAQ)));
    }

    public List<Mensagem> mensagensAtivas(String valor) {
        Set<TipoMensagem> tipos = new HashSet<>();
        return ativos(valor, MENSAGENS, item -> {
            TipoMensagem tipo;
            try {
                tipo = TipoMensagem.valueOf(campo(item, "chave", MENSAGENS));
            } catch (IllegalArgumentException erro) {
                throw invalida(MENSAGENS, "chave de mensagem desconhecida");
            }
            if (!tipos.add(tipo)) {
                throw invalida(MENSAGENS, "chave de mensagem duplicada");
            }
            return new Mensagem(tipo, campo(item, "texto", MENSAGENS));
        });
    }

    public void validar(String chave, String valor) {
        switch (chave) {
            case FAQ -> faqAtiva(valor);
            case MENSAGENS -> mensagensAtivas(valor);
            default -> { }
        }
    }

    private <T> List<T> ativos(String valor, String chave, Function<JsonNode, T> lerItem) {
        JsonNode lista;
        try {
            lista = leitor.readTree(valor);
        } catch (JsonProcessingException erro) {
            throw invalida(chave, "esperado um array JSON");
        }
        if (!lista.isArray()) {
            throw invalida(chave, "esperado um array JSON");
        }
        List<T> resultado = new ArrayList<>();
        for (JsonNode item : lista) {
            JsonNode ativo = item.path("ativo");
            if (!item.isObject() || !ativo.isBoolean()) {
                throw invalida(chave, "cada item deve informar ativo como booleano");
            }
            T conteudo = lerItem.apply(item);
            if (ativo.booleanValue()) {
                resultado.add(conteudo);
            }
        }
        return List.copyOf(resultado);
    }

    private static String campo(JsonNode item, String nome, String chave) {
        JsonNode valor = item.path(nome);
        if (!valor.isTextual() || valor.textValue().isBlank()) {
            throw invalida(chave, "campo obrigatório: " + nome);
        }
        return valor.textValue();
    }

    private static ConfiguracaoAutomacaoInvalidaException invalida(String chave, String motivo) {
        return new ConfiguracaoAutomacaoInvalidaException(chave + ": " + motivo);
    }

    public record ItemFaq(String pergunta, String resposta) {}

    public record Mensagem(TipoMensagem chave, String texto) {}

    public enum TipoMensagem {
        BOAS_VINDAS,
        FORA_DO_EXPEDIENTE,
        FERIADO,
        TRANSFERENCIA_PARA_ATENDENTE,
        SEM_ATENDENTES_DISPONIVEIS,
        AVISO_DE_DEMORA,
        APRESENTACAO_DO_ATENDENTE,
        FINALIZACAO_DO_ATENDIMENTO,
        ENCERRAMENTO_POR_INATIVIDADE,
        PEDIDO_DE_AVALIACAO,
        AGRADECIMENTO_PELA_AVALIACAO,
        TRANSFERENCIA_INDISPONIVEL,
        TRANSFERENCIA_AGUARDANDO_ATENDENTE,
        TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE
    }
}
