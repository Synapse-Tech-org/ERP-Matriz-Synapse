package com.synapse.crm.catalogo.domain.planilha;

import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

import com.synapse.crm.catalogo.domain.LeituraDeTexto;
import com.synapse.crm.catalogo.domain.TipoDeColuna;
import com.synapse.crm.catalogo.domain.ValoresDoProduto;

/**
 * Tipo sugerido para uma coluna nova a partir da amostra (desenho, secao 5.1, passo 2), nesta ordem: dinheiro
 * ({@code R$} ou sempre duas casas) → MOEDA; numeros → NUMERO; sim/nao → SIM_NAO; ate
 * {@value #MAXIMO_OPCOES_DE_LISTA} valores distintos repetidos → LISTA; {@code http} → URL; mais de 500
 * caracteres → TEXTO_LONGO; senao TEXTO. Celulas vazias nao contam; coluna toda vazia e TEXTO.
 */
public final class SugestaoDeTipo {

    public static final int MAXIMO_OPCOES_DE_LISTA = 8;

    private static final Pattern DINHEIRO = Pattern.compile("^\\s*[-+]?\\s*r\\$.*", Pattern.CASE_INSENSITIVE);
    private static final Pattern DUAS_CASAS = Pattern.compile(".*[.,]\\d{2}$");
    private static final Pattern URL = Pattern.compile("^(?i:https?)://\\S+$");

    private SugestaoDeTipo() {}

    public static TipoDeColuna sugerir(List<String> amostra) {
        List<String> valores = amostra.stream().map(v -> v == null ? "" : v.strip()).filter(v -> !v.isEmpty())
                .toList();
        if (valores.isEmpty()) {
            return TipoDeColuna.TEXTO;
        }
        if (valores.stream().allMatch(v -> LeituraDeTexto.numero(v).isPresent())) {
            boolean dinheiro = valores.stream().anyMatch(v -> DINHEIRO.matcher(v).matches())
                    || valores.stream().allMatch(v -> DUAS_CASAS.matcher(v).matches());
            return dinheiro ? TipoDeColuna.MOEDA : TipoDeColuna.NUMERO;
        }
        if (valores.stream().allMatch(v -> LeituraDeTexto.simNao(v).isPresent())) {
            return TipoDeColuna.SIM_NAO;
        }
        Set<String> distintos = new HashSet<>();
        valores.forEach(v -> distintos.add(v.toLowerCase(Locale.ROOT)));
        if (distintos.size() <= MAXIMO_OPCOES_DE_LISTA && distintos.size() < valores.size()) {
            return TipoDeColuna.LISTA;
        }
        if (valores.stream().allMatch(v -> URL.matcher(v).matches())) {
            return TipoDeColuna.URL;
        }
        boolean longo = valores.stream().anyMatch(v -> v.length() > ValoresDoProduto.MAXIMO_TEXTO);
        return longo ? TipoDeColuna.TEXTO_LONGO : TipoDeColuna.TEXTO;
    }
}
