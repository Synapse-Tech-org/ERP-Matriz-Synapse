package com.synapse.crm.catalogo.application.coluna;

import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.busca.EstadoDaBusca;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.sharedkernel.auditoria.Auditable;

/**
 * {@code POST /colunas/{id}/desativar}: a coluna some da tela, da IA e da busca, mas os valores ficam em
 * {@code produto.valores} e voltam ao reativar. Fixa nao desativa (422 {@code COLUNA_FIXA}).
 */
@Service
public class DesativarColunaUseCase {

    private final ColunaExistente existente;
    private final EstadoDaBusca busca;

    DesativarColunaUseCase(ColunaExistente existente, EstadoDaBusca busca) {
        this.existente = existente;
        this.busca = busca;
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    @Transactional
    @Auditable(acao = "DESATIVAR_COLUNA_DE_PRODUTO", entidadeTipo = "COLUNA_DE_PRODUTO")
    public ColunaDoProduto executar(UUID id) {
        ColunaDoProduto atual = existente.exigir(id);
        if (atual.fixa()) {
            throw new FalhaDoCatalogo(Motivo.COLUNA_FIXA);
        }
        if (!atual.ativa()) {
            return atual;
        }
        ColunaDoProduto gravada = existente.gravar(EdicaoDeColuna.comAtiva(atual, false), atual.versao());
        if (atual.pesquisavel()) {
            busca.avancar();
        }
        return gravada;
    }
}
