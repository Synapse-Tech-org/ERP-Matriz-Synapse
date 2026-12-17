package com.synapse.crm.core.domain.lead;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class DadosDigitadosNaFichaTest {

    @Test
    void cpfGravaSoDigitosEVazioLimpa() {
        assertThat(Cpf.normalizarDigitado(" 529.982.247-25 ")).isEqualTo("52998224725");
        assertThat(Cpf.normalizarDigitado("  ")).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"529.982.247-24", "11111111111", "123", "abc"})
    void cpfInvalidoERecusadoSemRepetirODocumento(String bruto) {
        assertThatThrownBy(() -> Cpf.normalizarDigitado(bruto))
                .isInstanceOf(CpfInvalidoException.class)
                .hasMessage("CPF invalido");
    }

    @Test
    void emailEAparadoEVazioLimpa() {
        assertThat(EmailDoLead.normalizar(" maria@cliente.com ")).isEqualTo("maria@cliente.com");
        assertThat(EmailDoLead.normalizar("")).isNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"maria", "maria@cliente", "ma ria@cliente.com", "@cliente.com", "a@b@c.com"})
    void emailForaDoFormatoERecusado(String bruto) {
        assertThatThrownBy(() -> EmailDoLead.normalizar(bruto)).isInstanceOf(EmailInvalidoException.class);
    }
}
