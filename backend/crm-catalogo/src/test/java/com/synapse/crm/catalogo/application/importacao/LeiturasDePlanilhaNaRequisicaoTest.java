package com.synapse.crm.catalogo.application.importacao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Duration;

import org.junit.jupiter.api.Test;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.ProtecoesDoCatalogo;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;

class LeiturasDePlanilhaNaRequisicaoTest {

    private final LeiturasDePlanilhaNaRequisicao leituras = new LeiturasDePlanilhaNaRequisicao(
            new ProtecoesDoCatalogo(1, 5, 5, Duration.ofHours(24), Duration.ofDays(30), 1, 1L));

    @Test
    void xlsxAlemDoTetoRespondeOcupadoSemEsperar() {
        FalhaDoCatalogo ocupada = leituras.ler(FormatoDePlanilha.XLSX, () -> capturar(
                () -> leituras.ler(FormatoDePlanilha.XLSX, () -> "segunda")));

        assertThat(ocupada.motivo()).isEqualTo(Motivo.LEITURA_DE_PLANILHA_OCUPADA);
    }

    @Test
    void permissaoVoltaDepoisDaLeituraMesmoComFalha() {
        assertThatThrownBy(() -> leituras.ler(FormatoDePlanilha.XLSX, () -> {
            throw new IllegalStateException("planilha ruim");
        })).isInstanceOf(IllegalStateException.class);

        assertThat(leituras.ler(FormatoDePlanilha.XLSX, () -> "de novo")).isEqualTo("de novo");
    }

    @Test
    void csvNaoPassaPeloTeto() {
        String dentro = leituras.ler(FormatoDePlanilha.XLSX,
                () -> leituras.ler(FormatoDePlanilha.CSV, () -> "csv lido"));

        assertThat(dentro).isEqualTo("csv lido");
    }

    private static FalhaDoCatalogo capturar(Runnable acao) {
        try {
            acao.run();
        } catch (FalhaDoCatalogo falha) {
            return falha;
        }
        throw new AssertionError("a segunda leitura deveria ter sido recusada");
    }
}
