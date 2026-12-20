package com.synapse.crm.app.catalogo;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.busca.ReindexarBuscaUseCase;
import com.synapse.crm.catalogo.application.massa.ProcessarAcoesEmMassaUseCase;
import com.synapse.crm.sharedkernel.identidade.ContextoDeServico;

/**
 * Jobs da frente A do catalogo (E258), no molde do {@code AgendadorDeFinalizacaoEmMassa}: bean separado dos
 * casos de uso transacionais (nada de auto-invocacao), contexto de servico explicito e uma rodada curta por
 * tick. Os casos de uso conferem a flag {@code automacao_produtos}: desligada, cada rodada e um no-op.
 */
@Component
public class AgendadorDoCatalogoDeProdutos {

    static final String MARCADOR_ALARME = "[ALERTA_CATALOGO_DE_PRODUTOS]";
    private static final Logger log = LoggerFactory.getLogger(AgendadorDoCatalogoDeProdutos.class);

    private final ProcessarAcoesEmMassaUseCase acoes;
    private final ReindexarBuscaUseCase reindexar;

    public AgendadorDoCatalogoDeProdutos(ProcessarAcoesEmMassaUseCase acoes, ReindexarBuscaUseCase reindexar) {
        this.acoes = acoes;
        this.reindexar = reindexar;
    }

    @Scheduled(fixedDelayString = "${synapse.catalogo.processamento.intervalo-acoes-em-massa-ms}")
    public void processarAcoesEmMassa() {
        try {
            ContextoDeServico.executarComo("catalogo-acoes-em-massa", acoes::executar);
        } catch (RuntimeException erro) {
            log.error("{} rodada de acao em massa falhou: tipoErro={}", MARCADOR_ALARME, erro.getClass().getSimpleName(),
                    erro);
        }
    }

    @Scheduled(fixedDelayString = "${synapse.catalogo.processamento.intervalo-reindexacao-ms}")
    public void reindexarBusca() {
        try {
            ContextoDeServico.executarComo("catalogo-reindexacao", reindexar::executar);
        } catch (RuntimeException erro) {
            log.error("{} rodada de reindexacao falhou: tipoErro={}", MARCADOR_ALARME, erro.getClass().getSimpleName(),
                    erro);
        }
    }
}
