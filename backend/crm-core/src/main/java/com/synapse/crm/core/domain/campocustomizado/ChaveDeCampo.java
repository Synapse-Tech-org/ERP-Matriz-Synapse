package com.synapse.crm.core.domain.campocustomizado;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Set;

/**
 * Gera a chave a partir do rotulo, no formato do {@code CHECK chk_campo_customizado_chave}. A chave
 * e o caminho dentro do JSONB do lead: gerada uma vez, nunca muda.
 */
public final class ChaveDeCampo {

    /** Reservada: a fidelizacao de aniversario le esta chave, sempre como DATA. */
    public static final String DATA_NASCIMENTO = "data_nascimento";

    /** Colidiriam com rotas de {@code /api/v1/campos-customizados}. */
    private static final Set<String> ROTAS = Set.of("ordem", "gestao");

    private static final int MINIMO = 3;
    private static final int MAXIMO = 60;
    private static final String PREFIXO = "campo_";

    private ChaveDeCampo() {}

    /** Rotulo sem acento, caixa nem pontuacao: serve para a chave e para achar rotulo repetido. */
    public static String normalizar(String rotulo) {
        return Normalizer.normalize(rotulo, Normalizer.Form.NFKD)
                .replaceAll("\\p{M}", "")
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "_")
                .replaceAll("^_+|_+$", "");
    }

    public static String doRotulo(String rotulo, Set<String> emUso) {
        String base = normalizar(rotulo);
        if (base.equals(DATA_NASCIMENTO) || base.equals("data_de_nascimento")) {
            return DATA_NASCIMENTO;
        }
        if (base.length() < MINIMO || !Character.isLetter(base.charAt(0))) {
            base = PREFIXO + base;
        }
        base = cortar(base, MAXIMO);
        String candidata = base;
        for (int numero = 2; emUso.contains(candidata) || ROTAS.contains(candidata); numero++) {
            String sufixo = "_" + numero;
            candidata = cortar(base, MAXIMO - sufixo.length()) + sufixo;
        }
        return candidata;
    }

    private static String cortar(String texto, int tamanho) {
        String cortado = texto.length() <= tamanho ? texto : texto.substring(0, tamanho);
        return cortado.replaceAll("_+$", "");
    }
}
