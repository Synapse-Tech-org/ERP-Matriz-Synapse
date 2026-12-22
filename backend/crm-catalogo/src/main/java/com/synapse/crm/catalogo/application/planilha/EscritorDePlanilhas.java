package com.synapse.crm.catalogo.application.planilha;

import java.io.OutputStream;
import java.util.List;

import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;

/**
 * Porta de escrita de planilhas em streaming. CSV: UTF-8 com BOM, {@code ;}, CRLF, toda celula entre aspas e
 * protecao contra formula. XLSX: janela de linhas em memoria, so celulas de texto e numero.
 */
public interface EscritorDePlanilhas {

    /** Abre o gravador e escreve o cabecalho. Fechar o gravador termina o arquivo (nao fecha {@code destino}). */
    Gravador abrir(FormatoDePlanilha formato, OutputStream destino, List<String> cabecalho);

    /** Recebe linhas; celula e {@code String}, {@code Number} ou {@code null} (vazia). */
    interface Gravador extends AutoCloseable {

        void linha(List<?> celulas);

        @Override
        void close();
    }
}
