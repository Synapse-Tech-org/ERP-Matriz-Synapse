package com.synapse.crm.catalogo.application.coluna;

import java.util.Map;
import java.util.UUID;

import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;

/** Recusas comuns aos casos de uso de coluna: 404, 409 com a coluna atual e o limite de ativas. */
@Component
class ColunaExistente {

    private final ColunaRepositorio colunas;
    private final LimitesDoCatalogo limites;

    ColunaExistente(ColunaRepositorio colunas, LimitesDoCatalogo limites) {
        this.colunas = colunas;
        this.limites = limites;
    }

    ColunaDoProduto exigir(UUID id) {
        return colunas.buscar(id).orElseThrow(() -> new FalhaDoCatalogo(Motivo.NAO_ENCONTRADO));
    }

    FalhaDoCatalogo conflito(UUID id) {
        return new FalhaDoCatalogo(Motivo.CONFLITO_DE_VERSAO, Map.of("atual", exigir(id)));
    }

    ColunaDoProduto gravar(ColunaDoProduto nova, int versaoEsperada) {
        return colunas.atualizar(nova, versaoEsperada).orElseThrow(() -> conflito(nova.id()));
    }

    /** Mais uma ativa passaria do limite (as fixas contam). */
    void exigirVagaParaMaisUma() {
        if (colunas.contarAtivas() >= limites.colunasAtivas()) {
            throw new FalhaDoCatalogo(Motivo.LIMITE_DE_COLUNAS, Map.of("limite", limites.colunasAtivas()));
        }
    }

    static void recusarSeHa(long produtos, Motivo motivo) {
        if (produtos > 0) {
            throw new FalhaDoCatalogo(motivo, Map.of("produtosQueImpedem", produtos));
        }
    }
}
