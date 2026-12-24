package com.synapse.crm.catalogo.domain.planilha;

import java.util.List;

/**
 * Uma linha lida da planilha, com as celulas ja aparadas (celula ausente = texto vazio).
 *
 * @param numero numero da linha como o usuario ve na planilha (cabecalho costuma ser a 1); e o que vai para
 *     {@code linha_checkpoint}, {@code produto.importacao_linha} e as recusas
 */
public record LinhaDaPlanilha(int numero, List<String> celulas) {

    public LinhaDaPlanilha {
        if (numero < 1) {
            throw new IllegalArgumentException("numero de linha comeca em 1");
        }
        celulas = celulas.stream().map(c -> c == null ? "" : c.strip()).toList();
    }

    /** Texto da celula; fora da linha vale vazio. */
    public String celula(int indice) {
        return indice >= 0 && indice < celulas.size() ? celulas.get(indice) : "";
    }

    /** Linha sem nenhum conteudo: a importacao a ignora (nao conta nem recusa). */
    public boolean vazia() {
        return celulas.stream().allMatch(String::isEmpty);
    }
}
