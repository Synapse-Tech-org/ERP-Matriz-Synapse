package com.synapse.crm.catalogo.application.importacao;

import java.nio.file.Path;

/**
 * Porta do download do CSV de uma planilha publica do Google Sheets, com a protecao contra SSRF do desenho
 * (secao 5.4): DNS so publico, sem proxy, sem cookie, redirecionamento a mao so para a lista fixa.
 *
 * <p>Falhas: {@code PLANILHA_NAO_PUBLICA}, {@code LINK_INVALIDO} (redirecionamento para fora da lista),
 * {@code ARQUIVO_GRANDE_DEMAIS}, {@code GOOGLE_INDISPONIVEL} (rede, 5xx, circuito aberto).
 */
public interface BaixadorDoGoogleSheets {

    /**
     * Grava o CSV em {@code destino}.
     *
     * @param maximo bytes aceitos; o corpo e cortado logo depois
     */
    void baixar(LinkDoGoogleSheets link, Path destino, long maximo);
}
