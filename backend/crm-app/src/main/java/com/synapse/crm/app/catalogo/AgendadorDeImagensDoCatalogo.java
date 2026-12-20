package com.synapse.crm.app.catalogo;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.foto.LimparImagensDoCatalogoUseCase;
import com.synapse.crm.catalogo.application.foto.ProcessarImagensDoCatalogoUseCase;
import com.synapse.crm.sharedkernel.identidade.ContextoDeServico;

/**
 * Dois ciclos curtos e independentes das fotos do catalogo (E258, secao 3.4): processar (reivindica e despacha
 * para o {@code catalogoImagensExecutor}) e limpar (recusa esgotadas, expira e remove objetos). Cada um chama um
 * bean separado — nunca metodo do proprio agendador — em contexto de servico; uma rodada que falha e logada com
 * marcador e a seguinte retoma. Com a flag {@code automacao_produtos} desligada, as duas nao fazem nada.
 */
@Component
public class AgendadorDeImagensDoCatalogo {

    static final String MARCADOR_ALARME = "[ALERTA_FOTOS_DO_CATALOGO]";
    private static final Logger log = LoggerFactory.getLogger(AgendadorDeImagensDoCatalogo.class);

    private final ProcessarImagensDoCatalogoUseCase processar;
    private final LimparImagensDoCatalogoUseCase limpar;

    public AgendadorDeImagensDoCatalogo(
            ProcessarImagensDoCatalogoUseCase processar, LimparImagensDoCatalogoUseCase limpar) {
        this.processar = processar;
        this.limpar = limpar;
    }

    @Scheduled(
            initialDelayString = "${synapse.catalogo.imagens.intervalo-ms}",
            fixedDelayString = "${synapse.catalogo.imagens.intervalo-ms}")
    public void processarImagens() {
        try {
            ContextoDeServico.executarComo("catalogo-imagens", processar::executar);
        } catch (RuntimeException erro) {
            log.error("{} rodada de fotos falhou: tipoErro={}", MARCADOR_ALARME, erro.getClass().getSimpleName(), erro);
        }
    }

    @Scheduled(
            initialDelayString = "${synapse.catalogo.imagens.limpeza-intervalo-ms}",
            fixedDelayString = "${synapse.catalogo.imagens.limpeza-intervalo-ms}")
    public void limparImagens() {
        try {
            ContextoDeServico.executarComo("catalogo-imagens-limpeza", limpar::executar);
        } catch (RuntimeException erro) {
            log.error("{} limpeza de fotos falhou: tipoErro={}", MARCADOR_ALARME, erro.getClass().getSimpleName(), erro);
        }
    }
}
