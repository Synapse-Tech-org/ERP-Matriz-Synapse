package com.synapse.crm.catalogo.application.exportacao;

import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.planilha.ParametrosDasPlanilhas;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/**
 * {@code GET /exportacoes/{id}}: progresso; concluida e ainda valida traz a URL assinada (5 min,
 * {@code Content-Disposition: attachment}). Depois de {@code validade-da-exportacao} a URL some. So quem pediu a
 * exportacao a enxerga: o arquivo e o catalogo inteiro, e o id de outra pessoa responde 404 (nao revela que existe).
 */
@Service
public class ConsultarExportacaoUseCase {

    private final ExportacoesRepositorio exportacoes;
    private final ArmazenamentoDoCatalogo armazenamento;
    private final LimitesDoCatalogo limites;
    private final ParametrosDasPlanilhas parametros;
    private final UsuarioContext usuario;
    private final Clock relogio;

    public ConsultarExportacaoUseCase(ExportacoesRepositorio exportacoes, ArmazenamentoDoCatalogo armazenamento,
            LimitesDoCatalogo limites, ParametrosDasPlanilhas parametros, UsuarioContext usuario, Clock relogio) {
        this.usuario = usuario;
        this.exportacoes = exportacoes;
        this.armazenamento = armazenamento;
        this.limites = limites;
        this.parametros = parametros;
        this.relogio = relogio;
    }

    /** @param url presente so quando {@code CONCLUIDA} e dentro da validade */
    public record Situacao(UUID id, String status, Integer total, int processadas, Optional<URI> url,
            Optional<String> erro) {}

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    public Situacao executar(UUID id) {
        Exportacao e = exportacoes.buscar(id)
                .filter(exportacao -> exportacao.criadoPor().equals(usuario.atual().id()))
                .orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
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
