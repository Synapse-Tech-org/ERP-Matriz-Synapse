package com.synapse.crm.catalogo.application.exportacao;

import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.planilha.ParametrosDasPlanilhas;

/**
 * {@code GET /exportacoes/{id}}: progresso; concluida e ainda valida traz a URL assinada (5 min,
 * {@code Content-Disposition: attachment}). Depois de {@code validade-da-exportacao} a URL some.
 */
@Service
public class ConsultarExportacaoUseCase {

    private final ExportacoesRepositorio exportacoes;
    private final ArmazenamentoDoCatalogo armazenamento;
    private final LimitesDoCatalogo limites;
    private final ParametrosDasPlanilhas parametros;
    private final Clock relogio;

    public ConsultarExportacaoUseCase(ExportacoesRepositorio exportacoes, ArmazenamentoDoCatalogo armazenamento,
            LimitesDoCatalogo limites, ParametrosDasPlanilhas parametros, Clock relogio) {
        this.exportacoes = exportacoes;
        this.armazenamento = armazenamento;
        this.limites = limites;
        this.parametros = parametros;
        this.relogio = relogio;
    }

    /** @param url presente so quando {@code CONCLUIDA} e dentro da validade */
    public record Situacao(UUID id, String status, Integer total, int processadas, Optional<URI> url,
            Optional<String> erro) {}

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.produtos')")
    public Situacao executar(UUID id) {
        Exportacao e = exportacoes.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
        Optional<URI> url = valida(e)
                ? Optional.of(armazenamento.urlDeLeitura(e.objeto(), limites.urlDeLeitura().download(),
                        Optional.of("produtos." + e.formato().extensao())))
                : Optional.empty();
        return new Situacao(e.id(), e.status(), e.total(), e.processadas(), url, Optional.ofNullable(e.erro()));
    }

    private boolean valida(Exportacao e) {
        return Exportacao.CONCLUIDA.equals(e.status()) && e.objeto() != null && e.concluidaEm() != null
                && e.concluidaEm().plus(parametros.validadeDaExportacao()).isAfter(Instant.now(relogio));
    }
}
