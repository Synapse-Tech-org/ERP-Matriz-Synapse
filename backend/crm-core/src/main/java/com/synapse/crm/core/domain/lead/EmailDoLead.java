package com.synapse.crm.core.domain.lead;

import java.util.regex.Pattern;

/** E-mail digitado na ficha: confere so o formato, a mesma conferencia que a tela faz. */
public final class EmailDoLead {

    private static final int TAMANHO_MAXIMO = 200;
    private static final Pattern FORMATO = Pattern.compile("^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$");

    private EmailDoLead() {}

    /** Vazio vira {@code null} (limpa o campo); fora do formato e recusado. */
    public static String normalizar(String bruto) {
        String email = bruto.strip();
        if (email.isEmpty()) {
            return null;
        }
        if (email.length() > TAMANHO_MAXIMO || !FORMATO.matcher(email).matches()) {
            throw new EmailInvalidoException();
        }
        return email;
    }
}
