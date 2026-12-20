package com.synapse.crm.catalogo.domain;

import java.math.BigDecimal;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * A unica normalizacao de texto da busca do catalogo — usada para gravar {@code produto.busca} e
 * {@code produto.nome_ordem} e para quebrar a pergunta em termos. Gravacao e consulta precisam passar pela
 * mesma funcao; uma segunda versao, mesmo "equivalente", faz a busca perder resultados em silencio.
 *
 * <p>Sem {@code unaccent} no banco (desenho, secao 1): o acento sai aqui, em Java, e o GIN trigram indexa o
 * texto ja normalizado.
 */
public final class TextoDeBusca {

    public static final String SEPARADOR = " | ";
    public static final int MAXIMO = 8_000;
    public static final int MAXIMO_TERMOS = 8;
    public static final int TAMANHO_MINIMO_DO_TERMO = 2;

    /** Palavras vazias da pergunta em pt-BR, ja normalizadas. */
    public static final Set<String> PALAVRAS_VAZIAS = Set.of(
            "de", "da", "do", "das", "dos", "e", "o", "a", "os", "as", "um", "uma", "para", "com", "tem",
            "voce", "voces", "quero", "preciso", "qual", "quais");

    private static final Pattern MARCAS = Pattern.compile("\\p{M}+");
    private static final Pattern ESPACOS = Pattern.compile("\\s+");
    private static final Pattern FORA_DE_TERMO = Pattern.compile("[^\\p{L}\\p{N}]+");

    private TextoDeBusca() {}

    /** NFD, sem marcas (acentos), minusculo, espacos colapsados, sem bordas. {@code null} vira vazio. */
    public static String normalizar(String texto) {
        if (texto == null) {
            return "";
        }
        String semAcento = MARCAS.matcher(Normalizer.normalize(texto, Normalizer.Form.NFD)).replaceAll("");
        return ESPACOS.matcher(semAcento.toLowerCase(Locale.ROOT)).replaceAll(" ").strip();
    }

    /**
     * Texto de {@code produto.busca}: nome, codigo (se a coluna {@code codigo} for pesquisavel) e os valores
     * das colunas ativas e pesquisaveis, na ordem da tela, normalizados e unidos por {@value #SEPARADOR}.
     * Numeros entram como texto simples ({@code 189.9}); SIM_NAO nao entra (sim/nao nao ajuda a achar nada).
     * Cortado em {@value #MAXIMO} caracteres.
     *
     * @param colunas todas as colunas do catalogo; esta funcao escolhe as que participam
     */
    public static String montar(String nome, String codigo, Map<String, ?> valores,
            Collection<ColunaDoProduto> colunas) {
        List<String> partes = new ArrayList<>();
        adicionar(partes, normalizar(nome));
        List<ColunaDoProduto> pesquisaveis = colunas.stream()
                .filter(c -> c.ativa() && c.pesquisavel())
                .sorted(Comparator.comparingInt(ColunaDoProduto::ordem))
                .toList();
        for (ColunaDoProduto coluna : pesquisaveis) {
            if (ColunaDoProduto.CHAVE_CODIGO.equals(coluna.chave())) {
                adicionar(partes, normalizar(codigo));
            } else if (!coluna.ehColunaReal() && coluna.tipo() != TipoDeColuna.SIM_NAO) {
                adicionar(partes, comoTexto(valores == null ? null : valores.get(coluna.chave())));
            }
        }
        return cortar(String.join(SEPARADOR, partes));
    }

    /**
     * Termos uteis da pergunta: normalizada, quebrada em espaco e pontuacao, sem termos de menos de
     * {@value #TAMANHO_MINIMO_DO_TERMO} caracteres nem palavras vazias, sem repeticao, no maximo
     * {@value #MAXIMO_TERMOS}. Sem termo util devolve lista vazia — quem busca responde "nada".
     */
    public static List<String> termos(String pergunta) {
        Set<String> termos = new LinkedHashSet<>();
        for (String termo : FORA_DE_TERMO.split(normalizar(pergunta))) {
            if (termos.size() == MAXIMO_TERMOS) {
                break;
            }
            if (termo.length() >= TAMANHO_MINIMO_DO_TERMO && !PALAVRAS_VAZIAS.contains(termo)) {
                termos.add(termo);
            }
        }
        return List.copyOf(termos);
    }

    private static String comoTexto(Object valor) {
        if (valor instanceof BigDecimal numero) {
            return numero.toPlainString();
        }
        if (valor instanceof Number numero) {
            return new BigDecimal(numero.toString()).toPlainString();
        }
        return valor instanceof String texto ? normalizar(texto) : "";
    }

    private static void adicionar(List<String> partes, String parte) {
        if (!parte.isEmpty()) {
            partes.add(parte);
        }
    }

    private static String cortar(String texto) {
        if (texto.length() <= MAXIMO) {
            return texto;
        }
        int fim = Character.isHighSurrogate(texto.charAt(MAXIMO - 1)) ? MAXIMO - 1 : MAXIMO;
        return texto.substring(0, fim);
    }
}
