package com.synapse.crm.catalogo.domain;

import java.util.Set;
import java.util.regex.Pattern;

/**
 * Gera a chave de uma coluna nova a partir do rotulo (desenho, secao 3.3). A chave e o caminho dentro de
 * {@code produto.valores} e do filtro {@code f.<chave>}: gerada uma vez, nunca muda, mesmo que o rotulo mude.
 *
 * <p>Passos: {@link TextoDeBusca#normalizar} → tudo que nao e {@code [a-z0-9]} vira {@code _} (sem
 * {@code _} nas bordas) → prefixo {@code c_} se comecar com digito ou tiver menos de 3 caracteres → corta em
 * 60 → sufixo {@code _2}, {@code _3}... enquanto a chave existir. O resultado sempre casa com
 * {@link ColunaDoProduto#CHAVE_SEGURA}.
 */
public final class GeradorDeChaveDeColuna {

    /** Nomes de campo do produto: uma coluna com essa chave confundiria a exportacao, a IA e a tela. */
    public static final Set<String> RESERVADAS = Set.of(
            ColunaDoProduto.CHAVE_NOME, ColunaDoProduto.CHAVE_CODIGO, "id", "ativo", "versao", "origem", "foto");

    private static final int MINIMO = 3;
    private static final int MAXIMO = 60;
    private static final String PREFIXO = "c_";
    private static final String QUANDO_NAO_SOBRA_NADA = "coluna";
    private static final Pattern FORA_DA_CHAVE = Pattern.compile("[^a-z0-9]+");
    private static final Pattern SUBLINHADO_NAS_BORDAS = Pattern.compile("^_+|_+$");
    private static final Pattern SUBLINHADO_NO_FIM = Pattern.compile("_+$");

    private GeradorDeChaveDeColuna() {}

    /**
     * @param emUso chaves ja cadastradas (ativas ou nao — chave desativada continua ocupada)
     */
    public static String gerar(String rotulo, Set<String> emUso) {
        String base = cortar(base(rotulo), MAXIMO);
        String candidata = base;
        for (int numero = 2; emUso.contains(candidata) || RESERVADAS.contains(candidata); numero++) {
            String sufixo = "_" + numero;
            candidata = cortar(base, MAXIMO - sufixo.length()) + sufixo;
        }
        return candidata;
    }

    private static String base(String rotulo) {
        String base = FORA_DA_CHAVE.matcher(TextoDeBusca.normalizar(rotulo)).replaceAll("_");
        base = SUBLINHADO_NAS_BORDAS.matcher(base).replaceAll("");
        if (base.isEmpty()) {
            return QUANDO_NAO_SOBRA_NADA;
        }
        return base.length() < MINIMO || Character.isDigit(base.charAt(0)) ? PREFIXO + base : base;
    }

    private static String cortar(String texto, int tamanho) {
        String cortado = texto.length() <= tamanho ? texto : texto.substring(0, tamanho);
        return SUBLINHADO_NO_FIM.matcher(cortado).replaceAll("");
    }
}
