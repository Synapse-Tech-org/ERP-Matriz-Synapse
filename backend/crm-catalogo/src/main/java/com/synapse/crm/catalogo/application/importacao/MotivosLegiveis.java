package com.synapse.crm.catalogo.application.importacao;

import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.planilha.ErroDeCelula;

/**
 * Texto da recusa para o usuario ({@code produto_importacao_recusa.motivo}, progresso e {@code recusadas.csv}):
 * "Preço: número inválido; Código: já cadastrado". Usa o rotulo da coluna e nunca o conteudo da celula.
 */
final class MotivosLegiveis {

    static final int MAXIMO = 300;

    private static final Map<String, String> TEXTOS = Map.ofEntries(
            Map.entry("OBRIGATORIO", "obrigatório"),
            Map.entry("COLUNA_INEXISTENTE", "coluna inexistente"),
            Map.entry("TEXTO_GRANDE_DEMAIS", "texto grande demais"),
            Map.entry("TEXTO_INVALIDO", "texto inválido"),
            Map.entry("NUMERO_INVALIDO", "número inválido"),
            Map.entry("NUMERO_FORA_DA_FAIXA", "número fora da faixa"),
            Map.entry("MOEDA_FORA_DA_FAIXA", "valor fora da faixa"),
            Map.entry("SIM_NAO_INVALIDO", "use sim ou não"),
            Map.entry("OPCAO_INVALIDA", "opção fora da lista"),
            Map.entry("URL_INVALIDA", "endereço inválido"),
            Map.entry("VALORES_GRANDES_DEMAIS", "valores grandes demais"),
            Map.entry("CODIGO_EM_USO", "já cadastrado"),
            Map.entry("CODIGO_REPETIDO", "repetido no arquivo"));

    private final Map<String, String> rotulos;

    MotivosLegiveis(Collection<ColunaDoProduto> colunas) {
        this.rotulos = colunas.stream()
                .collect(Collectors.toMap(ColunaDoProduto::chave, ColunaDoProduto::rotulo, (a, b) -> a));
    }

    String descrever(List<ErroDeCelula> erros) {
        String texto = erros.stream()
                .map(e -> rotulos.getOrDefault(e.coluna(), e.coluna()) + ": "
                        + texto(e.motivo()))
                .distinct()
                .collect(Collectors.joining("; "));
        return texto.length() <= MAXIMO ? texto : texto.substring(0, MAXIMO - 1) + "…";
    }

    /** O motivo sozinho, sem rotulo: a previa ja aponta a celula. */
    static String texto(String codigo) {
        return TEXTOS.getOrDefault(codigo, codigo.toLowerCase(java.util.Locale.ROOT));
    }

    static Function<List<ErroDeCelula>, String> com(Collection<ColunaDoProduto> colunas) {
        return new MotivosLegiveis(colunas)::descrever;
    }
}
