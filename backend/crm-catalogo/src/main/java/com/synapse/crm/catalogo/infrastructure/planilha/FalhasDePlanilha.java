package com.synapse.crm.catalogo.infrastructure.planilha;

import java.util.Locale;
import java.util.Map;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;

/** Os textos de recusa da leitura. Para a tela e para {@code produto_importacao.erro}: sem conteudo do arquivo. */
final class FalhasDePlanilha {

    private FalhasDePlanilha() {}

    static FalhaDoCatalogo ilegivel() {
        return invalida("Não foi possível ler esta planilha. Confira se o arquivo não está corrompido.");
    }

    static FalhaDoCatalogo suspeita() {
        return invalida("O arquivo está compactado de forma suspeita e não pode ser lido.");
    }

    static FalhaDoCatalogo linhasDemais(int limite) {
        return invalida("A planilha passa de " + String.format(Locale.ROOT, "%,d", limite).replace(',', '.') + " linhas.");
    }

    static FalhaDoCatalogo colunasDemais(int limite) {
        return invalida("A planilha passa de " + limite + " colunas.");
    }

    static FalhaDoCatalogo tipo() {
        return new FalhaDoCatalogo(Motivo.TIPO_DE_ARQUIVO, "Envie uma planilha .xlsx ou .csv (sem macros).", Map.of());
    }

    static FalhaDoCatalogo abaInexistente() {
        return new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, "Aba não encontrada nesta planilha.", Map.of());
    }

    private static FalhaDoCatalogo invalida(String detalhe) {
        return new FalhaDoCatalogo(Motivo.PLANILHA_INVALIDA, detalhe, Map.of());
    }
}
