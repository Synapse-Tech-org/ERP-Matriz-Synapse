package com.synapse.crm.catalogo.application.importacao;

import java.util.Optional;
import java.util.function.Consumer;
import java.util.function.Predicate;

import org.springframework.stereotype.Component;

import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.planilha.ArquivoTemporario;
import com.synapse.crm.catalogo.application.planilha.LeitorDePlanilhas;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;
import com.synapse.crm.catalogo.domain.planilha.LinhaDaPlanilha;

/**
 * O arquivo guardado de uma importacao, lido sempre do mesmo jeito pela analise, pela previa e pelo job: a
 * primeira linha nao vazia e o cabecalho; as seguintes sao dados. Uma regra so, para o numero de linha da
 * previa ser o mesmo do processamento e das recusas.
 */
@Component
public class ArquivoDaImportacao {

    private final ArmazenamentoDoCatalogo armazenamento;
    private final LeitorDePlanilhas leitor;
    private final LimitesDoCatalogo limites;

    public ArquivoDaImportacao(ArmazenamentoDoCatalogo armazenamento, LeitorDePlanilhas leitor,
            LimitesDoCatalogo limites) {
        this.armazenamento = armazenamento;
        this.leitor = leitor;
        this.limites = limites;
    }

    /** Copia o objeto do storage para um arquivo local (o POI le {@code .xlsx} de arquivo, em streaming). */
    public ArquivoTemporario baixar(Importacao importacao) {
        return ArquivoTemporario.copiar(armazenamento.abrir(importacao.objeto()),
                limites.importacao().tamanhoMaximo().toBytes());
    }

    /**
     * @param cabecalho recebe a primeira linha nao vazia
     * @param dados recebe as demais; {@code false} para de ler
     */
    public void percorrer(ArquivoTemporario arquivo, Importacao importacao, Consumer<LinhaDaPlanilha> cabecalho,
            Predicate<LinhaDaPlanilha> dados) {
        percorrer(arquivo, importacao.fonte().formato(), importacao.abaEscolhida(), cabecalho, dados);
    }

    /** Variante com a aba explicita, para a analise que ainda nao a gravou. */
    public void percorrer(ArquivoTemporario arquivo, FormatoDePlanilha formato, Optional<String> aba,
            Consumer<LinhaDaPlanilha> cabecalho, Predicate<LinhaDaPlanilha> dados) {
        boolean[] cabecalhoLido = {false};
        leitor.percorrer(arquivo.caminho(), formato, aba, linha -> {
            if (!cabecalhoLido[0]) {
                cabecalhoLido[0] = true;
                cabecalho.accept(linha);
                return true;
            }
            return dados.test(linha);
        });
    }
}
