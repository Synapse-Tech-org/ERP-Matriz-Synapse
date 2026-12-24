package com.synapse.crm.catalogo.domain;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Le numero e sim/nao escritos por gente — celula de planilha, campo digitado. Aceita {@code 1.234,56},
 * {@code 1234,56}, {@code 1234.56}, {@code 1,234.56} e {@code R$ 12,90}; sim/nao/s/n/x/true/false/1/0.
 *
 * <p>Separadores, em ordem de decisao:
 * <ol>
 *   <li>virgula e ponto juntos: o ultimo e o decimal, o outro agrupa milhar;
 *   <li>so virgula: uma e decimal; varias agrupam milhar;
 *   <li>so ponto: varios agrupam milhar; um so agrupa milhar quando o numero tem a forma pt-BR
 *       {@code 1.234} (1 a 3 digitos sem zero a esquerda, ponto, exatamente 3 digitos) — senao e decimal.
 * </ol>
 * Agrupamento so vale em grupos de 3 ({@code 1.23.4} e recusado). O catalogo e pt-BR primeiro: {@code 1.234}
 * e mil duzentos e trinta e quatro; {@code 0.125} e {@code 12.5} continuam decimais.
 */
public final class LeituraDeTexto {

    private static final Pattern MOEDA = Pattern.compile("^r\\$", Pattern.CASE_INSENSITIVE);
    private static final Pattern ESPACOS = Pattern.compile("[\\s\\u00A0\\u202F]+");
    private static final Pattern SO_DIGITOS_E_SEPARADORES = Pattern.compile("^[0-9.,]+$");
    private static final Pattern MILHAR_PT_BR = Pattern.compile("^[1-9]\\d{0,2}\\.\\d{3}$");
    private static final Pattern DIGITOS = Pattern.compile("^\\d+$");
    private static final Set<String> VERDADEIROS = Set.of("sim", "s", "x", "true", "1", "verdadeiro");
    private static final Set<String> FALSOS = Set.of("nao", "n", "false", "0", "falso");

    private LeituraDeTexto() {}

    public static Optional<BigDecimal> numero(String texto) {
        if (texto == null) {
            return Optional.empty();
        }
        String limpo = ESPACOS.matcher(MOEDA.matcher(texto.strip()).replaceFirst("")).replaceAll("");
        boolean negativo = limpo.startsWith("-");
        String absoluto = negativo || limpo.startsWith("+") ? limpo.substring(1) : limpo;
        if (!SO_DIGITOS_E_SEPARADORES.matcher(absoluto).matches()) {
            return Optional.empty();
        }
        return emNotacaoSimples(absoluto).map(simples -> new BigDecimal((negativo ? "-" : "") + simples));
    }

    public static Optional<Boolean> simNao(String texto) {
        String normalizado = TextoDeBusca.normalizar(texto);
        if (VERDADEIROS.contains(normalizado)) {
            return Optional.of(Boolean.TRUE);
        }
        return FALSOS.contains(normalizado) ? Optional.of(Boolean.FALSE) : Optional.empty();
    }

    /** {@code 1.234,56} vira {@code 1234.56}; vazio quando os separadores nao fazem sentido. */
    private static Optional<String> emNotacaoSimples(String texto) {
        char decimal = separadorDecimal(texto);
        int posicao = decimal == 0 ? -1 : texto.lastIndexOf(decimal);
        String inteira = posicao < 0 ? texto : texto.substring(0, posicao);
        String fracao = posicao < 0 ? "" : texto.substring(posicao + 1);
        if (inteira.isEmpty() || (posicao >= 0 && !DIGITOS.matcher(fracao).matches())) {
            return Optional.empty();
        }
        return semAgrupamento(inteira).map(i -> fracao.isEmpty() ? i : i + "." + fracao);
    }

    /** O separador decimal, ou 0 quando nao ha parte decimal. */
    private static char separadorDecimal(String texto) {
        int virgula = texto.lastIndexOf(',');
        int ponto = texto.lastIndexOf('.');
        if (virgula >= 0 && ponto >= 0) {
            return virgula > ponto ? ',' : '.';
        }
        if (virgula >= 0) {
            return virgula == texto.indexOf(',') ? ',' : 0;
        }
        if (ponto >= 0 && ponto == texto.indexOf('.') && !MILHAR_PT_BR.matcher(texto).matches()) {
            return '.';
        }
        return 0;
    }

    /** Parte inteira so com digitos, ou agrupada de 3 em 3 por um unico tipo de separador. */
    private static Optional<String> semAgrupamento(String inteira) {
        if (DIGITOS.matcher(inteira).matches()) {
            return Optional.of(inteira);
        }
        boolean agrupadaPorPonto = inteira.matches("^\\d{1,3}(\\.\\d{3})+$");
        boolean agrupadaPorVirgula = inteira.matches("^\\d{1,3}(,\\d{3})+$");
        if (!agrupadaPorPonto && !agrupadaPorVirgula) {
            return Optional.empty();
        }
        return Optional.of(inteira.replace(".", "").replace(",", ""));
    }
}
