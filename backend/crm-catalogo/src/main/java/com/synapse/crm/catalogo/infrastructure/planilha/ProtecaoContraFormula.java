package com.synapse.crm.catalogo.infrastructure.planilha;

/**
 * Injecao de formula em CSV (OWASP "CSV Injection"): texto que comeca com {@code = + - @}, tab ou CR ganha um
 * apostrofo na frente, e o Excel/Sheets o mostra como texto em vez de executar. So texto: numero do catalogo
 * sai como numero e nunca passa por aqui.
 */
final class ProtecaoContraFormula {

    private static final String PERIGOSOS = "=+-@\t\r";

    private ProtecaoContraFormula() {}

    static String proteger(String texto) {
        if (texto == null || texto.isEmpty()) {
            return texto;
        }
        return PERIGOSOS.indexOf(texto.charAt(0)) >= 0 ? "'" + texto : texto;
    }
}
