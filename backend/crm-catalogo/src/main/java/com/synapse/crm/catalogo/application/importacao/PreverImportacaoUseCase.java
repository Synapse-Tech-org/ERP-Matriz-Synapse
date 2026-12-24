package com.synapse.crm.catalogo.application.importacao;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.IntStream;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.application.planilha.ArquivoTemporario;
import com.synapse.crm.catalogo.application.planilha.ParametrosDasPlanilhas;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.ModoDeImportacao;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha;
import com.synapse.crm.catalogo.domain.planilha.ErroDeCelula;
import com.synapse.crm.catalogo.domain.planilha.LinhaDaPlanilha;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao.DestinoDaColuna;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao.MapeamentoInvalidoException;
import com.synapse.crm.catalogo.domain.planilha.PlanejadorDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.ProdutoDaLinha;

/**
 * Passo 3 (secao 5.1): valida o mapeamento, mostra as primeiras linhas com os erros por celula — a mesma regra
 * do processamento, inclusive codigo ja cadastrado e repetido — e grava mapeamento e modo ({@code ANALISADA}).
 * Coluna nova: a tela cria antes por {@code POST /colunas} e mapeia para a chave devolvida.
 */
@Service
public class PreverImportacaoUseCase {

    private final ImportacoesRepositorio importacoes;
    private final ArquivoDaImportacao arquivos;
    private final ProdutosDaImportacao produtos;
    private final ColunaRepositorio colunas;
    private final ParametrosDasPlanilhas parametros;
    private final LeiturasDePlanilhaNaRequisicao leituras;

    public PreverImportacaoUseCase(ImportacoesRepositorio importacoes, ArquivoDaImportacao arquivos,
            ProdutosDaImportacao produtos, ColunaRepositorio colunas, ParametrosDasPlanilhas parametros,
            LeiturasDePlanilhaNaRequisicao leituras) {
        this.leituras = leituras;
        this.importacoes = importacoes;
        this.arquivos = arquivos;
        this.produtos = produtos;
        this.colunas = colunas;
        this.parametros = parametros;
    }

    /** @param celulas a linha como veio, com a largura do cabecalho */
    public record LinhaDaPrevia(int linha, List<String> celulas, List<ErroDeCelula> erros) {}

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    public List<LinhaDaPrevia> executar(UUID id, List<DestinoDaColuna> pedido, ModoDeImportacao modo) {
        if (modo == null) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, "Escolha o modo da importação.", Map.of());
        }
        Importacao importacao = ImportacaoEditavel.exigirEditavel(importacoes, id);
        if (!importacao.analisada()) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, "Analise a planilha antes da prévia.", Map.of());
        }
        List<ColunaDoProduto> colunas = this.colunas.todas();
        MapeamentoDaImportacao mapeamento = validar(pedido, importacao, colunas, modo);
        List<LinhaDaPlanilha> linhas = leituras.ler(importacao.fonte().formato(), () -> amostra(importacao));
        importacoes.registrarMapeamento(id, mapeamento.destinos(), modo);
        return prever(importacao, mapeamento, colunas, modo, linhas);
    }

    private List<LinhaDaPlanilha> amostra(Importacao importacao) {
        List<LinhaDaPlanilha> linhas = new ArrayList<>();
        try (ArquivoTemporario arquivo = arquivos.baixar(importacao)) {
            arquivos.percorrer(arquivo, importacao, cabecalho -> {}, linha -> {
                linhas.add(linha);
                return linhas.size() < parametros.amostra();
            });
        }
        return linhas;
    }

    private List<LinhaDaPrevia> prever(Importacao importacao, MapeamentoDaImportacao mapeamento,
            List<ColunaDoProduto> colunas, ModoDeImportacao modo, List<LinhaDaPlanilha> linhas) {
        List<ProdutoDaLinha> lidas = linhas.stream().map(mapeamento::ler).toList();
        List<String> codigos = lidas.stream().flatMap(p -> p.codigoComparavel().stream()).distinct().toList();
        List<DecisaoDaLinha> decisoes = new PlanejadorDaImportacao(importacao.id(), modo, mapeamento, colunas)
                .planejar(lidas, produtos.existentesPorCodigo(codigos), new HashSet<>());
        int largura = importacao.cabecalho().size();
        return IntStream.range(0, linhas.size())
                .mapToObj(i -> new LinhaDaPrevia(linhas.get(i).numero(),
                        IntStream.range(0, largura).mapToObj(linhas.get(i)::celula).toList(),
                        decisoes.get(i) instanceof DecisaoDaLinha.Recusar r ? legiveis(r.erros()) : List.of()))
                .toList();
    }

    /** Motivo em portugues ("número inválido"), como no progresso; o codigo fica so no servidor. */
    private static List<ErroDeCelula> legiveis(List<ErroDeCelula> erros) {
        return erros.stream().map(e -> new ErroDeCelula(e.indice(), e.coluna(), MotivosLegiveis.texto(e.motivo())))
                .toList();
    }

    private static MapeamentoDaImportacao validar(List<DestinoDaColuna> pedido, Importacao importacao,
            List<ColunaDoProduto> colunas, ModoDeImportacao modo) {
        try {
            return MapeamentoDaImportacao.validar(pedido, importacao.cabecalho().size(), colunas, modo);
        } catch (MapeamentoInvalidoException e) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, "Confira o mapeamento das colunas.",
                    Map.of("erros", List.of(Map.of("campo", e.coluna(), "motivo", e.problema().name()))));
        }
    }
}
