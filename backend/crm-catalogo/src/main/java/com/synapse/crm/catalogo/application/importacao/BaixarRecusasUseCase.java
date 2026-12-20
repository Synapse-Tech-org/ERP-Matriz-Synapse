package com.synapse.crm.catalogo.application.importacao;

import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.planilha.EscritorDePlanilhas;
import com.synapse.crm.catalogo.application.planilha.EscritorDePlanilhas.Gravador;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;

/**
 * Passo 7 (secao 5.1): {@code recusadas.csv} gerado em streaming, pagina a pagina de
 * {@code produto_importacao_recusa}, direto na resposta. Colunas: Linha, Motivo e as da planilha original
 * (com protecao contra formula, pelo escritor de CSV) — o usuario corrige e importa de novo.
 */
@Service
public class BaixarRecusasUseCase {

    static final int PAGINA = 1_000;

    private final ImportacoesRepositorio importacoes;
    private final EscritorDePlanilhas escritor;

    public BaixarRecusasUseCase(ImportacoesRepositorio importacoes, EscritorDePlanilhas escritor) {
        this.importacoes = importacoes;
        this.escritor = escritor;
    }

    /** Confere existencia e permissao antes de escrever qualquer byte. */
    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.produtos')")
    public Importacao exigir(UUID id) {
        return importacoes.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
    }

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.produtos')")
    public void executar(Importacao importacao, OutputStream destino) {
        List<String> cabecalho = new ArrayList<>(List.of("Linha", "Motivo"));
        cabecalho.addAll(importacao.cabecalho());
        try (Gravador csv = escritor.abrir(FormatoDePlanilha.CSV, destino, cabecalho)) {
            int ultima = 0;
            for (List<ImportacoesRepositorio.Recusa> pagina = importacoes.recusas(importacao.id(), ultima, PAGINA);
                    !pagina.isEmpty(); pagina = importacoes.recusas(importacao.id(), ultima, PAGINA)) {
                for (ImportacoesRepositorio.Recusa recusa : pagina) {
                    List<Object> linha = new ArrayList<>(List.of(Integer.toString(recusa.linha()), recusa.motivo()));
                    linha.addAll(recusa.celulas());
                    csv.linha(linha);
                    ultima = recusa.linha();
                }
            }
        }
    }
}
