package com.synapse.crm.catalogo.infrastructure.planilha;

import java.util.List;
import java.util.function.Predicate;

import com.synapse.crm.catalogo.domain.planilha.LinhaDaPlanilha;

/**
 * Entrega as linhas ao consumidor, aplicando os limites de linhas e colunas iguais para CSV e XLSX, e separa
 * "o consumidor pediu para parar" e "o consumidor lancou" do erro de leitura: so este ultimo vira
 * {@code PLANILHA_INVALIDA}. Uma falha de banco no meio de um lote nunca pode virar "planilha corrompida".
 */
final class ColetorDeLinhas {

    /** Interrompe a leitura sem ser erro de arquivo. */
    static final class Interrupcao extends RuntimeException {

        private static final long serialVersionUID = 1L;

        Interrupcao() {
            super(null, null, false, false);
        }
    }

    private final Predicate<LinhaDaPlanilha> consumidor;
    private final int linhasMaximas;
    private final int colunasMaximas;
    private int naoVazias;
    private boolean parou;
    private RuntimeException erroDoConsumidor;

    /** @param linhasMaximas linhas de dados aceitas (o cabecalho nao conta) */
    ColetorDeLinhas(Predicate<LinhaDaPlanilha> consumidor, int linhasMaximas, int colunasMaximas) {
        this.consumidor = consumidor;
        this.linhasMaximas = linhasMaximas;
        this.colunasMaximas = colunasMaximas;
    }

    /** @throws Interrupcao carregando {@code PLANILHA_INVALIDA} quando a coluna passa do limite */
    void exigirColuna(int indice) {
        if (indice >= colunasMaximas) {
            interromper(FalhasDePlanilha.colunasDemais(colunasMaximas));
        }
    }

    /** @throws Interrupcao quando o consumidor parou ou lancou, ou quando as linhas passam do limite */
    void entregar(int numero, List<String> celulas) {
        LinhaDaPlanilha linha = new LinhaDaPlanilha(numero, celulas);
        if (linha.vazia()) {
            return;
        }
        if (++naoVazias > linhasMaximas + 1) {
            interromper(FalhasDePlanilha.linhasDemais(linhasMaximas));
        }
        boolean continuar = false;
        try {
            continuar = consumidor.test(linha);
        } catch (RuntimeException e) {
            interromper(e);
        }
        if (!continuar) {
            parou = true;
            throw new Interrupcao();
        }
    }

    private void interromper(RuntimeException causa) {
        erroDoConsumidor = causa;
        throw new Interrupcao();
    }

    /** Depois de qualquer excecao da leitura: relanca a do consumidor/limite ou diz se foi parada pedida. */
    boolean interrompido() {
        if (erroDoConsumidor != null) {
            throw erroDoConsumidor;
        }
        return parou;
    }
}
