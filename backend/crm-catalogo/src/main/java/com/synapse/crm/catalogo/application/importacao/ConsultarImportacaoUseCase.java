package com.synapse.crm.catalogo.application.importacao;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.planilha.ParametrosDasPlanilhas;
import com.synapse.crm.catalogo.domain.StatusDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.FonteDaImportacao;

/**
 * Passo 5 (secao 5.1): progresso de uma importacao e a {@code PROCESSANDO} da instancia (aviso no topo da aba).
 * Leitura: basta {@code automacao.ver} — quem so le a aba tambem precisa saber que ha importacao em curso.
 */
@Service
public class ConsultarImportacaoUseCase {

    private final ImportacoesRepositorio importacoes;
    private final ParametrosDasPlanilhas parametros;

    public ConsultarImportacaoUseCase(ImportacoesRepositorio importacoes, ParametrosDasPlanilhas parametros) {
        this.importacoes = importacoes;
        this.parametros = parametros;
    }

    /**
     * @param erros as primeiras recusas, por linha
     * @param erro texto legivel quando {@code FALHOU}
     */
    public record Progresso(UUID id, StatusDaImportacao status, FonteDaImportacao fonte, Integer total,
            int processadas, int criadas, int atualizadas, int recusadas, List<RecusaResumida> erros, String erro,
            boolean cancelamentoSolicitado, Instant iniciadaEm, Instant concluidaEm) {}

    public record RecusaResumida(int linha, String motivo) {}

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.ver')")
    public Progresso executar(UUID id) {
        return progresso(importacoes.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO)));
    }

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.ver')")
    public Optional<Progresso> ativa() {
        return importacoes.ativa().map(this::progresso);
    }

    Progresso progresso(Importacao i) {
        List<RecusaResumida> erros = i.recusadas() == 0 ? List.of()
                : importacoes.recusas(i.id(), 0, parametros.errosNoProgresso()).stream()
                        .map(r -> new RecusaResumida(r.linha(), r.motivo()))
                        .toList();
        return new Progresso(i.id(), i.status(), i.fonte(), i.total(), i.processadas(), i.criadas(),
                i.atualizadas(), i.recusadas(), erros, i.erro(), i.cancelamentoSolicitado(), i.iniciadaEm(),
                i.concluidaEm());
    }
}
