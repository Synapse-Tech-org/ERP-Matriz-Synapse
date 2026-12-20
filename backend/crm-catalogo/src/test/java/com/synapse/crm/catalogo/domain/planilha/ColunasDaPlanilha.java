package com.synapse.crm.catalogo.domain.planilha;

import java.util.List;
import java.util.UUID;

import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TipoDeColuna;

/** Colunas dos testes da planilha: as cinco da V150 e variacoes. */
final class ColunasDaPlanilha {

    private ColunasDaPlanilha() {}

    static ColunaDoProduto coluna(String chave, String rotulo, TipoDeColuna tipo, ColunaDoProduto.Origem origem,
            boolean ativa, List<String> opcoes) {
        boolean fixa = chave.equals("nome") || chave.equals("codigo");
        return new ColunaDoProduto(UUID.randomUUID(), chave, rotulo, tipo, opcoes, 10, chave.equals("nome"), fixa,
                true, null, ativa, fixa, origem, 0);
    }

    static ColunaDoProduto coluna(String chave, String rotulo, TipoDeColuna tipo) {
        return coluna(chave, rotulo, tipo, ColunaDoProduto.Origem.MANUAL, true, List.of());
    }

    static List<ColunaDoProduto> padrao() {
        return List.of(
                coluna("nome", "Nome", TipoDeColuna.TEXTO),
                coluna("codigo", "Código", TipoDeColuna.TEXTO),
                coluna("preco", "Preço", TipoDeColuna.MOEDA),
                coluna("descricao", "Descrição", TipoDeColuna.TEXTO_LONGO),
                coluna("estoque", "Estoque", TipoDeColuna.NUMERO));
    }
}
