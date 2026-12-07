package com.synapse.crm.core.domain.etapa;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.UUID;

import org.junit.jupiter.api.Test;

/** E237: regra da descricao da etapa, sem Spring. */
class EtapaAtendimentoDescricaoTest {

    private static EtapaAtendimento comDescricao(String descricao) {
        return EtapaAtendimento.nova("Novo contato", (short) 1, null, ResultadoEtapa.EM_ANDAMENTO, descricao);
    }

    @Test
    void removeEspacosSoDasPontas() {
        assertThat(comDescricao("  Pediu  orçamento.\n").descricao()).isEqualTo("Pediu  orçamento.");
    }

    @Test
    void vazioOuSoEspacosViraNull() {
        assertThat(comDescricao("").descricao()).isNull();
        assertThat(comDescricao(" \n\t ").descricao()).isNull();
        assertThat(comDescricao(null).descricao()).isNull();
    }

    @Test
    void aceitaMilCaracteresDepoisDeLimparERecusaMilEUm() {
        assertThat(comDescricao(" " + "a".repeat(1000) + " ").descricao()).hasSize(1000);
        assertThatThrownBy(() -> comDescricao("a".repeat(1001)))
                .isInstanceOf(DescricaoDeEtapaInvalidaException.class)
                .hasMessageContaining("1000");
    }

    @Test
    void edicaoComNullPreservaEComVazioLimpa() {
        EtapaAtendimento etapa = comDescricao("Antiga.");

        assertThat(etapa.com("Novo contato", (short) 1, null, null, null).descricao()).isEqualTo("Antiga.");
        assertThat(etapa.com("Novo contato", (short) 1, null, null, "").descricao()).isNull();
        assertThat(etapa.com("Novo contato", (short) 1, null, null, "Nova.").descricao()).isEqualTo("Nova.");
    }

    @Test
    void construtorAntigoNasceSemDescricao() {
        var etapa = new EtapaAtendimento(UUID.randomUUID(), "Proposta", (short) 2, "warning", ResultadoEtapa.EM_ANDAMENTO);

        assertThat(etapa.descricao()).isNull();
    }
}
