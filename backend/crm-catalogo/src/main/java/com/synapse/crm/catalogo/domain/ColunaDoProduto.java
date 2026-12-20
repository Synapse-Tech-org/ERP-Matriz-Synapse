package com.synapse.crm.catalogo.domain;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Uma coluna do catalogo ({@code produto_coluna}). As regras daqui repetem os CHECKs da V150 de proposito: a
 * chave vira caminho JSONB em {@code produto.valores} e filtro {@code f.<chave>}, entao precisa ser segura ja
 * no dominio; o banco continua sendo quem garante que nem um INSERT direto foge do formato.
 *
 * <p>{@code nome} e {@code codigo} sao colunas fixas cujo valor mora nas colunas reais de {@code produto}, nao
 * em {@code valores}: existem aqui so para rotulo, ordem, largura e (no codigo) {@code pesquisavel}.
 *
 * @param largura largura padrao na tela, em px; {@code null} deixa a tela decidir
 */
public record ColunaDoProduto(
        UUID id,
        String chave,
        String rotulo,
        TipoDeColuna tipo,
        List<String> opcoes,
        int ordem,
        boolean obrigatoria,
        boolean pesquisavel,
        boolean visivelParaIa,
        Integer largura,
        boolean ativa,
        boolean fixa,
        Origem origem,
        int versao) {

    public static final String CHAVE_NOME = "nome";
    public static final String CHAVE_CODIGO = "codigo";
    /** Mesmo padrao do CHECK de {@code produto_coluna.chave} (V150) — nao pode divergir. */
    public static final Pattern CHAVE_SEGURA = Pattern.compile("^[a-z][a-z0-9_]{2,59}$");
    public static final int MAXIMO_ROTULO = 80;
    public static final int MAXIMO_OPCOES = 100;
    public static final int MAXIMO_OPCAO = 60;
    public static final int LARGURA_MINIMA = 60;
    public static final int LARGURA_MAXIMA = 800;

    /** De onde vem a coluna ({@code produto_coluna.origem}). Coluna ERP e somente leitura em produto ERP. */
    public enum Origem {
        MANUAL,
        ERP
    }

    public ColunaDoProduto {
        Objects.requireNonNull(id, "id");
        Objects.requireNonNull(tipo, "tipo");
        Objects.requireNonNull(origem, "origem");
        exigirChaveSegura(chave);
        rotulo = rotuloValido(rotulo);
        opcoes = tipo.aceitaOpcoes() ? opcoesValidas(opcoes) : List.of();
        exigirLarguraValida(largura);
    }

    /** O valor desta coluna mora em {@code produto.nome}/{@code produto.codigo}, nao em {@code valores}. */
    public boolean ehColunaReal() {
        return CHAVE_NOME.equals(chave) || CHAVE_CODIGO.equals(chave);
    }

    /** Coluna que participa de {@code valores}: ativa e nao real. */
    public boolean guardaValor() {
        return ativa && !ehColunaReal();
    }

    private static void exigirChaveSegura(String chave) {
        if (chave == null || !CHAVE_SEGURA.matcher(chave).matches()) {
            throw new ColunaInvalidaException("chave de coluna fora do padrao " + CHAVE_SEGURA + ": " + chave);
        }
    }

    private static String rotuloValido(String rotulo) {
        String limpo = rotulo == null ? "" : rotulo.strip();
        if (limpo.isEmpty() || limpo.length() > MAXIMO_ROTULO) {
            throw new ColunaInvalidaException("rotulo vazio ou maior que " + MAXIMO_ROTULO + " caracteres");
        }
        return limpo;
    }

    private static List<String> opcoesValidas(List<String> opcoes) {
        Set<String> unicas = new LinkedHashSet<>();
        for (String opcao : opcoes == null ? List.<String>of() : opcoes) {
            String limpa = opcao == null ? "" : opcao.strip();
            if (limpa.length() > MAXIMO_OPCAO) {
                throw new ColunaInvalidaException("opcao maior que " + MAXIMO_OPCAO + " caracteres");
            }
            if (!limpa.isEmpty()) {
                unicas.add(limpa);
            }
        }
        if (unicas.isEmpty() || unicas.size() > MAXIMO_OPCOES) {
            throw new ColunaInvalidaException("LISTA exige de 1 a " + MAXIMO_OPCOES + " opcoes");
        }
        return List.copyOf(unicas);
    }

    private static void exigirLarguraValida(Integer largura) {
        if (largura != null && (largura < LARGURA_MINIMA || largura > LARGURA_MAXIMA)) {
            throw new ColunaInvalidaException(
                    "largura fora de " + LARGURA_MINIMA + ".." + LARGURA_MAXIMA + ": " + largura);
        }
    }
}
