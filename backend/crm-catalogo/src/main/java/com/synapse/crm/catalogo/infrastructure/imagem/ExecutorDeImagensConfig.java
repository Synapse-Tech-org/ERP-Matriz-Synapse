package com.synapse.crm.catalogo.infrastructure.imagem;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import com.synapse.crm.catalogo.application.foto.ParametrosDasImagens;
import com.synapse.crm.catalogo.application.foto.ProcessarImagensDoCatalogoUseCase;

/**
 * Bulkhead das fotos (desenho, secao 1, linha CPU): {@value ProcessarImagensDoCatalogoUseCase#EXECUTOR} com poucas
 * threads e fila curta. Decodificar e reduzir imagem nao ocupa o scheduler compartilhado nem as threads HTTP; fila
 * cheia devolve a reivindicacao (sem gastar tentativa) para a proxima rodada, em vez de crescer sem limite.
 */
@Configuration
class ExecutorDeImagensConfig {

    @Bean(ProcessarImagensDoCatalogoUseCase.EXECUTOR)
    ThreadPoolTaskExecutor catalogoImagensExecutor(ParametrosDasImagens parametros) {
        var executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(parametros.trabalhadores());
        executor.setMaxPoolSize(parametros.trabalhadores());
        executor.setQueueCapacity(parametros.fila());
        executor.setThreadNamePrefix("catalogo-imagens-");
        executor.setDaemon(true);
        executor.setWaitForTasksToCompleteOnShutdown(false);
        return executor;
    }
}
