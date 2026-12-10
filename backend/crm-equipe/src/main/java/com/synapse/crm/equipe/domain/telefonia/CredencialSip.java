package com.synapse.crm.equipe.domain.telefonia;

import java.util.Optional;

/**
 * Credencial SIP de um ramal, como a central a entrega. Segredo: vive so durante a requisicao do proprio
 * usuario, nunca em banco, cache ou log. O {@link #toString()} nao revela nada.
 */
public record CredencialSip(String usuario, String senha, String dominio) {

    /** Valor que a central devolve quando o ramal nao tem dominio proprio (doc retrieve-sip-credentials). */
    static final String DOMINIO_PUBLICO = "public";

    public CredencialSip {
        if (usuario == null || usuario.isBlank() || senha == null || senha.isEmpty()
                || dominio == null || dominio.isBlank()) {
            throw new IllegalArgumentException("credencial SIP incompleta");
        }
    }

    /**
     * Dominio para o registro SIP. Quando a central devolve {@code public}, a documentacao manda usar o
     * nome de dominio da conta; sem ele configurado, nao ha como registrar.
     */
    public Optional<String> dominioParaRegistro(String dominioDaConta) {
        if (!DOMINIO_PUBLICO.equalsIgnoreCase(dominio.strip())) {
            return Optional.of(dominio.strip());
        }
        return dominioDaConta == null || dominioDaConta.isBlank()
                ? Optional.empty()
                : Optional.of(dominioDaConta.strip());
    }

    @Override
    public String toString() {
        return "CredencialSip[redigida]";
    }
}
