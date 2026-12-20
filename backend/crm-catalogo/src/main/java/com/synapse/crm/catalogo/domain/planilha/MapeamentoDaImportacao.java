package com.synapse.crm.catalogo.domain.planilha;

import java.util.Collection;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.ModoDeImportacao;

/**
 * Qual coluna da planilha vai para qual coluna do catalogo ({@code produto_importacao.mapeamento}). So existe
 * valido: {@link #validar} confere indices, colunas ativas, destino repetido, {@code nome} mapeado e, no modo
 * {@code ATUALIZAR_POR_CODIGO}, {@code codigo} mapeado.
 */
public final class MapeamentoDaImportacao {

    /** Um par do mapeamento. {@code coluna} nula = coluna da planilha ignorada. */
    public record DestinoDaColuna(int indice, String coluna) {}

    /** Por que o mapeamento foi recusado — vai para a API como {@code erros[].motivo}. */
    public enum Problema {
        INDICE_FORA_DA_PLANILHA,
        INDICE_REPETIDO,
        COLUNA_INEXISTENTE,
        COLUNA_REPETIDA,
        NOME_NAO_MAPEADO,
        CODIGO_NAO_MAPEADO
    }

    /** Mapeamento recusado; {@code coluna} e a chave pedida (ou {@code nome}/{@code codigo} quando faltou). */
    public static final class MapeamentoInvalidoException extends RuntimeException {

        private static final long serialVersionUID = 1L;
        private final Problema problema;
        private final String coluna;

        MapeamentoInvalidoException(Problema problema, String coluna) {
            super(problema.name(), null, false, false);
            this.problema = problema;
            this.coluna = coluna;
        }

        public Problema problema() {
            return problema;
        }

        public String coluna() {
            return coluna;
        }
    }

    private final Map<Integer, String> colunaPorIndice;

    private MapeamentoDaImportacao(Map<Integer, String> colunaPorIndice) {
        this.colunaPorIndice = Collections.unmodifiableMap(colunaPorIndice);
    }

    /**
     * @param largura quantas colunas o cabecalho tem
     * @param colunas todas as colunas do catalogo; so as ativas sao destino valido
     * @throws MapeamentoInvalidoException no primeiro problema encontrado
     */
    public static MapeamentoDaImportacao validar(List<DestinoDaColuna> pedido, int largura,
            Collection<ColunaDoProduto> colunas, ModoDeImportacao modo) {
        Objects.requireNonNull(modo, "modo");
        Map<String, ColunaDoProduto> ativas = colunas.stream().filter(ColunaDoProduto::ativa)
                .collect(Collectors.toMap(ColunaDoProduto::chave, Function.identity()));
        Map<Integer, String> porIndice = new LinkedHashMap<>();
        Set<String> usadas = new HashSet<>();
        for (DestinoDaColuna destino : pedido == null ? List.<DestinoDaColuna>of() : pedido) {
            exigir(destino.indice() >= 0 && destino.indice() < largura, Problema.INDICE_FORA_DA_PLANILHA,
                    destino.coluna());
            exigir(!porIndice.containsKey(destino.indice()), Problema.INDICE_REPETIDO, destino.coluna());
            if (destino.coluna() == null) {
                continue;
            }
            exigir(ativas.containsKey(destino.coluna()), Problema.COLUNA_INEXISTENTE, destino.coluna());
            exigir(usadas.add(destino.coluna()), Problema.COLUNA_REPETIDA, destino.coluna());
            porIndice.put(destino.indice(), destino.coluna());
        }
        exigir(usadas.contains(ColunaDoProduto.CHAVE_NOME), Problema.NOME_NAO_MAPEADO, ColunaDoProduto.CHAVE_NOME);
        exigir(!modo.exigeCodigo() || usadas.contains(ColunaDoProduto.CHAVE_CODIGO), Problema.CODIGO_NAO_MAPEADO,
                ColunaDoProduto.CHAVE_CODIGO);
        return new MapeamentoDaImportacao(porIndice);
    }

    /** Pares com destino, na ordem do pedido. */
    public List<DestinoDaColuna> destinos() {
        return colunaPorIndice.entrySet().stream().map(e -> new DestinoDaColuna(e.getKey(), e.getValue())).toList();
    }

    public Optional<Integer> indiceDe(String coluna) {
        return colunaPorIndice.entrySet().stream()
                .filter(e -> e.getValue().equals(coluna))
                .map(Map.Entry::getKey)
                .findFirst();
    }

    /** Le a linha pelo mapeamento: nome, codigo e os demais valores ainda como texto da celula. */
    public ProdutoDaLinha ler(LinhaDaPlanilha linha) {
        Map<String, String> valores = new LinkedHashMap<>();
        String nome = "";
        String codigo = "";
        for (Map.Entry<Integer, String> par : colunaPorIndice.entrySet()) {
            String celula = linha.celula(par.getKey());
            switch (par.getValue()) {
                case ColunaDoProduto.CHAVE_NOME -> nome = celula;
                case ColunaDoProduto.CHAVE_CODIGO -> codigo = celula;
                default -> valores.put(par.getValue(), celula);
            }
        }
        return new ProdutoDaLinha(linha.numero(), nome, codigo.isEmpty() ? null : codigo, valores);
    }

    private static void exigir(boolean condicao, Problema problema, String coluna) {
        if (!condicao) {
            throw new MapeamentoInvalidoException(problema, coluna == null ? "" : coluna);
        }
    }
}
