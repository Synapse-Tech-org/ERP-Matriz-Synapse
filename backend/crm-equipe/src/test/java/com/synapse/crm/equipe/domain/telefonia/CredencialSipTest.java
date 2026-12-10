package com.synapse.crm.equipe.domain.telefonia;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CredencialSipTest {

    private static final String SENHA_FALSA = "senha-falsa-unitario";

    @Test
    @DisplayName("domain=public usa o dominio da conta (documentacao retrieve-sip-credentials)")
    void publicoUsaDominioDaConta() {
        var credencial = new CredencialSip("201", SENHA_FALSA, "public");

        assertThat(credencial.dominioParaRegistro(" pabx.exemplo.test ")).contains("pabx.exemplo.test");
        assertThat(new CredencialSip("201", SENHA_FALSA, "PUBLIC").dominioParaRegistro("pabx.exemplo.test"))
                .contains("pabx.exemplo.test");
    }

    @Test
    @DisplayName("domain=public sem dominio da conta configurado: nao ha como registrar")
    void publicoSemDominioDaConta() {
        var credencial = new CredencialSip("201", SENHA_FALSA, "public");

        assertThat(credencial.dominioParaRegistro("")).isEmpty();
        assertThat(credencial.dominioParaRegistro(null)).isEmpty();
    }

    @Test
    @DisplayName("dominio proprio do ramal prevalece sobre o da conta")
    void dominioProprioPrevalece() {
        assertThat(new CredencialSip("201", SENHA_FALSA, "ramal.exemplo.test").dominioParaRegistro("conta.exemplo.test"))
                .contains("ramal.exemplo.test");
    }

    @Test
    @DisplayName("toString nunca revela a senha")
    void toStringRedigido() {
        assertThat(new CredencialSip("201", SENHA_FALSA, "public").toString())
                .doesNotContain(SENHA_FALSA)
                .doesNotContain("201");
    }

    @Test
    @DisplayName("credencial incompleta e recusada sem ecoar os valores")
    void incompletaRecusada() {
        assertThatThrownBy(() -> new CredencialSip("201", "", "public"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> new CredencialSip(" ", SENHA_FALSA, "public"))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageNotContaining(SENHA_FALSA);
        assertThatThrownBy(() -> new CredencialSip("201", SENHA_FALSA, null))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
