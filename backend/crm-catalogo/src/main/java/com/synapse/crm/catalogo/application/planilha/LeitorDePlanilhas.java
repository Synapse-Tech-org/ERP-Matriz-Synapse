package com.synapse.crm.catalogo.application.planilha;

import java.nio.file.Path;
import java.util.List;
import java.util.Optional;
import java.util.function.Predicate;

import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;
import com.synapse.crm.catalogo.domain.planilha.LinhaDaPlanilha;

/**
 * Porta de leitura de planilhas em streaming (desenho, secao 5.2). O adaptador nunca carrega a planilha
 * inteira, nunca avalia formula (usa o valor em cache) e nunca le macro.
 *
 * <p>Falhas: tipo nao aceito → {@code TIPO_DE_ARQUIVO} (415); arquivo corrompido, zip bomb, linhas ou colunas
 * acima do limite → {@code PLANILHA_INVALIDA} (422) com detalhe legivel e sem conteudo do arquivo.
 */
public interface LeitorDePlanilhas {

    /**
     * Confirma o tipo pelo conteudo (a extensao do nome so precisa concordar). Recusa {@code .xls}, {@code .xlsm}
     * e qualquer pacote com macro.
     */
    FormatoDePlanilha identificar(Path arquivo, String nomeOriginal);

    /** Nomes das abas, na ordem do arquivo; CSV nao tem abas (lista vazia). */
    List<String> abas(Path arquivo, FormatoDePlanilha formato);

    /**
     * Entrega as linhas nao vazias, na ordem, ate o fim ou ate o consumidor devolver {@code false}.
     *
     * @param aba so para XLSX; vazio = primeira aba. Aba inexistente → {@code ENTRADA_INVALIDA}
     */
    void percorrer(Path arquivo, FormatoDePlanilha formato, Optional<String> aba,
            Predicate<LinhaDaPlanilha> consumidor);
}
