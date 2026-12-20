package com.synapse.crm.app.catalogo;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.exportacao.ProcessarExportacaoUseCase;
import com.synapse.crm.catalogo.application.importacao.LimparImportacoesUseCase;
import com.synapse.crm.catalogo.application.importacao.ProcessarImportacaoUseCase;
import com.synapse.crm.sharedkernel.identidade.ContextoDeServico;

/**
 * Jobs da importacao e da exportacao do catalogo (E258, desenho secao 5.3). Cada rodada e limitada pelo tempo
 * ({@code rodada-maxima}) e pelo lease; com a flag desligada os casos de uso nao fazem nada. Uma falha e logada
 * so com o tipo, sem pilha: a mensagem de um erro do banco pode trazer o valor de uma celula. A rodada
 * seguinte retoma do checkpoint.
 */
@Component
public class AgendadorDePlanilhasDoCatalogo {

    static final String MARCADOR_ALARME = "[ALERTA_CATALOGO_PLANILHAS]";
    private static final Logger log = LoggerFactory.getLogger(AgendadorDePlanilhasDoCatalogo.class);

    private final ProcessarImportacaoUseCase importacao;
    private final ProcessarExportacaoUseCase exportacao;
    private final LimparImportacoesUseCase limpeza;

    public AgendadorDePlanilhasDoCatalogo(ProcessarImportacaoUseCase importacao,
            ProcessarExportacaoUseCase exportacao, LimparImportacoesUseCase limpeza) {
        this.importacao = importacao;
        this.exportacao = exportacao;
        this.limpeza = limpeza;
    }

    @Scheduled(fixedDelayString = "${synapse.catalogo.planilhas.intervalo-ms}")
    public void processarImportacao() {
        try {
            ContextoDeServico.executarComo("catalogo-importacao", importacao::executar);
        } catch (RuntimeException erro) {
            log.error("{} rodada de importacao falhou: tipoErro={}", MARCADOR_ALARME, erro.getClass().getSimpleName());
        }
    }

    @Scheduled(fixedDelayString = "${synapse.catalogo.planilhas.intervalo-ms}")
    public void processarExportacao() {
        try {
            ContextoDeServico.executarComo("catalogo-exportacao", exportacao::executar);
        } catch (RuntimeException erro) {
            log.error("{} rodada de exportacao falhou: tipoErro={}", MARCADOR_ALARME, erro.getClass().getSimpleName());
        }
    }

    /** Retencao: expira importacoes abertas e apaga recusas antigas. Primeira rodada so depois de um intervalo. */
    @Scheduled(fixedDelayString = "${synapse.catalogo.protecoes.limpeza-intervalo-ms}",
            initialDelayString = "${synapse.catalogo.protecoes.limpeza-intervalo-ms}")
    public void limparImportacoes() {
        try {
            ContextoDeServico.executarComo("catalogo-limpeza-importacoes", limpeza::executar);
        } catch (RuntimeException erro) {
            log.error("{} limpeza das importacoes falhou: tipoErro={}", MARCADOR_ALARME, erro.getClass().getSimpleName());
        }
    }
}
