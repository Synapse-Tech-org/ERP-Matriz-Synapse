package com.synapse.crm.catalogo.application.coluna;

import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.busca.EstadoDaBusca;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.sharedkernel.auditoria.Auditable;

/**
 * {@code POST /colunas/{id}/reativar}: os valores preservados voltam a aparecer. Respeita o limite de ativas
 * (422 {@code LIMITE_DE_COLUNAS}).
 */
@Service
public class ReativarColunaUseCase {

    private final ColunaExistente existente;
    private final EstadoDaBusca busca;

    ReativarColunaUseCase(ColunaExistente existente, EstadoDaBusca busca) {
        this.existente = existente;
        this.busca = busca;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    @Transactional
    @Auditable(acao = "REATIVAR_COLUNA_DE_PRODUTO", entidadeTipo = "COLUNA_DE_PRODUTO")
    public ColunaDoProduto executar(UUID id) {
        ColunaDoProduto atual = existente.exigir(id);
        if (atual.ativa()) {
            return atual;
        }
        existente.exigirVagaParaMaisUma();
        ColunaDoProduto gravada = existente.gravar(EdicaoDeColuna.comAtiva(atual, true), atual.versao());
        if (atual.pesquisavel()) {
            busca.avancar();
        }
        return gravada;
    }
}
