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
    public static final String LISTA_ATENDENTE_INDISPONIVEL = "ia.distribuicao.lista.atendente_indisponivel";
    public static final String SETOR_DO_VINCULO = "ia.distribuicao.setor_do_vinculo";
    public static final String PERFIL_NOME = "ia.perfil.nome";
    public static final String PERFIL_INSTRUCOES = "ia.perfil.instrucoes";
    public static final String PERFIL_TOM = "ia.perfil.tom";
    public static final String PERFIL_TAMANHO = "ia.perfil.tamanho";

    /** Espelham automacao/src/conversa/agente/perfil.ts; vazio no tom e no tamanho = usar o painel da automacao. */
    static final int LIMITE_NOME = 100;
    static final int LIMITE_INSTRUCOES = 4000;
    static final List<String> OPCOES_ATENDENTE_INDISPONIVEL = List.of("OBRIGATORIO", "NAO_OBRIGATORIO", "ESCOLHA");
    static final List<String> OPCOES_TOM = List.of("Formal", "Equilibrado", "Próximo");
    static final List<String> OPCOES_TAMANHO = List.of("Curtas", "Médias", "Detalhadas");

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

    /**
     * O perfil vazio usa o painel; o setor do vinculo vazio nao prioriza nenhum setor na triagem.
     */
    public boolean aceitaVazio(String chave) {
        return PERFIL_NOME.equals(chave)
                || PERFIL_INSTRUCOES.equals(chave)
                || PERFIL_TOM.equals(chave)
                || PERFIL_TAMANHO.equals(chave)
                || SETOR_DO_VINCULO.equals(chave);
    }

    public void validar(String chave, String valor) {
        switch (chave) {
            case FAQ -> faqAtiva(valor);
            case MENSAGENS -> mensagensAtivas(valor);
            case LISTA_ATENDENTE_INDISPONIVEL -> exigirUmDe(chave, valor, OPCOES_ATENDENTE_INDISPONIVEL, false);
            case SETOR_DO_VINCULO -> {
                if (!valor.isEmpty() && !valor.matches("(?i)[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")) {
                    throw invalida(chave, "esperado UUID do setor ou vazio");
                }
            }
            case PERFIL_NOME -> limitar(chave, valor, LIMITE_NOME);
            case PERFIL_INSTRUCOES -> limitar(chave, valor, LIMITE_INSTRUCOES);
            case PERFIL_TOM -> exigirUmDe(chave, valor, OPCOES_TOM, true);
            case PERFIL_TAMANHO -> exigirUmDe(chave, valor, OPCOES_TAMANHO, true);
            default -> { }
        }
    }

    private static void limitar(String chave, String valor, int limite) {
        if (valor.length() > limite) {
            throw invalida(chave, "no maximo " + limite + " caracteres");
        }
    }

    private static void exigirUmDe(String chave, String valor, List<String> opcoes, boolean aceitaVazio) {
        if (aceitaVazio && valor.isEmpty()) {
            return;
        }
        if (!opcoes.contains(valor)) {
            throw invalida(chave, "esperado " + (aceitaVazio ? "vazio ou " : "") + "um de " + opcoes);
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
        TRANSFERENCIA_AGUARDANDO_FORA_EXPEDIENTE,
        ATENDENTE_ESCOLHIDO_INDISPONIVEL
    }
}
