package com.synapse.crm.catalogo.application.importacao;

import java.util.concurrent.Semaphore;
import java.util.function.Supplier;

import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.ProtecoesDoCatalogo;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;

/**
 * Teto de leituras de {@code .xlsx} ao mesmo tempo na thread HTTP (analise e previa), por replica. O POI abre o
 * pacote inteiro (estilos, strings compartilhadas) mesmo para 20 linhas; sem teto, varias analises simultaneas de
 * planilhas grandes disputam a memoria do processo que tambem atende o Atendimento. CSV le em streaming de
 * verdade e nao passa por aqui; o job de importacao ja e um so por vez.
 *
 * <p>Nao espera: ocupado responde 503 {@code LEITURA_DE_PLANILHA_OCUPADA} com {@code Retry-After}.
 */
@Component
public class LeiturasDePlanilhaNaRequisicao {

    private final Semaphore permissoes;

    public LeiturasDePlanilhaNaRequisicao(ProtecoesDoCatalogo protecoes) {
        this.permissoes = new Semaphore(protecoes.leiturasDePlanilhaSimultaneas());
    }

    public <T> T ler(FormatoDePlanilha formato, Supplier<T> leitura) {
        if (formato != FormatoDePlanilha.XLSX) {
            return leitura.get();
        }
        if (!permissoes.tryAcquire()) {
            throw new FalhaDoCatalogo(Motivo.LEITURA_DE_PLANILHA_OCUPADA);
        }
        try {
            return leitura.get();
        } finally {
            permissoes.release();
        }
    }
}
