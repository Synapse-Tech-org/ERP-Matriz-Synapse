package com.synapse.crm.catalogo.domain.planilha;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TextoDeBusca;

/**
 * Sugere para qual coluna do catalogo vai cada coluna da planilha (desenho, secao 5.1, passo 2), em tres
 * niveis de confianca: rotulo ou chave iguais depois de normalizar; sinonimo conhecido; similaridade de
 * trigramas ≥ {@value #SIMILARIDADE_MINIMA} (a mesma conta do {@code pg_trgm}, feita aqui em Java). Cada
 * coluna do catalogo recebe no maximo uma coluna da planilha — a de maior confianca, e na ordem da planilha
 * no empate.
 */
public final class SugestaoDeMapeamento {

    public static final double SIMILARIDADE_MINIMA = 0.6;

    /** Sinonimos ja normalizados → chave da coluna padrao. So valem se a coluna existir e estiver ativa. */
    static final Map<String, String> SINONIMOS = Map.ofEntries(
            Map.entry("produto", "nome"), Map.entry("item", "nome"), Map.entry("descricao do produto", "nome"),
            Map.entry("ref", "codigo"), Map.entry("referencia", "codigo"), Map.entry("sku", "codigo"),
            Map.entry("cod", "codigo"), Map.entry("codigo", "codigo"),
            Map.entry("valor", "preco"), Map.entry("preco", "preco"),
            Map.entry("qtd", "estoque"), Map.entry("quantidade", "estoque"), Map.entry("saldo", "estoque"));

    private static final Pattern FORA_DE_PALAVRA = Pattern.compile("[^a-z0-9]+");
    private static final double EXATO = 3;
    private static final double SINONIMO = 2;

    private SugestaoDeMapeamento() {}

    /** @return uma chave (ou vazio) por coluna do cabecalho, na mesma ordem */
    public static List<Optional<String>> sugerir(List<String> cabecalho, Collection<ColunaDoProduto> colunas) {
        List<ColunaDoProduto> ativas = colunas.stream().filter(ColunaDoProduto::ativa).toList();
        List<Candidato> candidatos = new ArrayList<>();
        for (int indice = 0; indice < cabecalho.size(); indice++) {
            String titulo = normalizar(cabecalho.get(indice));
            if (titulo.isEmpty()) {
                continue;
            }
            for (ColunaDoProduto coluna : ativas) {
                double nota = nota(titulo, coluna);
                if (nota >= SIMILARIDADE_MINIMA) {
                    candidatos.add(new Candidato(indice, coluna.chave(), nota));
                }
            }
        }
        candidatos.sort(Comparator.comparingDouble(Candidato::nota).reversed()
                .thenComparingInt(Candidato::indice));
        List<Optional<String>> sugestao = new ArrayList<>();
        cabecalho.forEach(c -> sugestao.add(Optional.empty()));
        Set<String> usadas = new HashSet<>();
        for (Candidato candidato : candidatos) {
            if (sugestao.get(candidato.indice()).isEmpty() && usadas.add(candidato.chave())) {
                sugestao.set(candidato.indice(), Optional.of(candidato.chave()));
            }
        }
        return sugestao;
    }

    private record Candidato(int indice, String chave, double nota) {}

    private static double nota(String titulo, ColunaDoProduto coluna) {
        String rotulo = normalizar(coluna.rotulo());
        String chave = normalizar(coluna.chave());
        if (titulo.equals(rotulo) || titulo.equals(chave)) {
            return EXATO;
        }
        if (coluna.chave().equals(SINONIMOS.get(titulo))) {
            return SINONIMO;
        }
        return Math.max(similaridade(titulo, rotulo), similaridade(titulo, chave));
    }

    /** Minusculo, sem acento, so letras e digitos separados por um espaco ({@code "Preço (R$)"} → {@code "preco r"}). */
    static String normalizar(String texto) {
        return FORA_DE_PALAVRA.matcher(TextoDeBusca.normalizar(texto)).replaceAll(" ").strip();
    }

    /** Similaridade de trigramas do {@code pg_trgm}: |A ∩ B| / |A ∪ B| sobre os trigramas das palavras. */
    static double similaridade(String a, String b) {
        Set<String> ta = trigramas(a);
        Set<String> tb = trigramas(b);
        if (ta.isEmpty() || tb.isEmpty()) {
            return 0;
        }
        Set<String> comuns = new HashSet<>(ta);
        comuns.retainAll(tb);
        return (double) comuns.size() / (ta.size() + tb.size() - comuns.size());
    }

    /** Cada palavra ganha dois espacos antes e um depois, como no {@code pg_trgm}. */
    private static Set<String> trigramas(String texto) {
        Set<String> trigramas = new HashSet<>();
        for (String palavra : texto.split(" ")) {
            if (palavra.isEmpty()) {
                continue;
            }
            String cercada = "  " + palavra + " ";
            for (int i = 0; i + 3 <= cercada.length(); i++) {
                trigramas.add(cercada.substring(i, i + 3));
            }
        }
        return trigramas;
    }
}
