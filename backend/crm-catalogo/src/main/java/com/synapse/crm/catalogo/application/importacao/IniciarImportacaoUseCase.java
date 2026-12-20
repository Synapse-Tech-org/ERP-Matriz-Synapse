package com.synapse.crm.catalogo.application.importacao;

import java.time.Clock;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.domain.StatusDaImportacao;

/**
 * Passo 4 (secao 5.1): {@code ANALISADA} → {@code PROCESSANDO}; o job assume em ate uma rodada. Uma importacao
 * por vez na instancia: o indice unico parcial {@code uq_produto_importacao_ativa} decide a corrida e a outra
 * recebe 409 {@code IMPORTACAO_EM_ANDAMENTO}.
 */
@Service
public class IniciarImportacaoUseCase {

    private final ImportacoesRepositorio importacoes;
    private final Clock relogio;

    public IniciarImportacaoUseCase(ImportacoesRepositorio importacoes, Clock relogio) {
        this.importacoes = importacoes;
        this.relogio = relogio;
    }

    @PreAuthorize("hasAnyRole('GESTOR', 'SUBGESTOR', 'ADMINISTRADOR') and @capacidades.permite('automacao.produtos')")
    public StatusDaImportacao executar(UUID id) {
        Importacao importacao = ImportacaoEditavel.exigirEditavel(importacoes, id);
        if (importacao.status() != StatusDaImportacao.ANALISADA
                || !importacoes.iniciar(id, Instant.now(relogio))) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, "Confira a prévia antes de processar.", Map.of());
        }
        return StatusDaImportacao.PROCESSANDO;
    }
}
