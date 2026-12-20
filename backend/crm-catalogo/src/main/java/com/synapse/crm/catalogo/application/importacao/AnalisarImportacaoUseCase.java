package com.synapse.crm.catalogo.application.importacao;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.IntStream;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.application.planilha.ArquivoTemporario;
import com.synapse.crm.catalogo.application.planilha.LeitorDePlanilhas;
import com.synapse.crm.catalogo.application.planilha.ParametrosDasPlanilhas;
import com.synapse.crm.catalogo.domain.TipoDeColuna;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;
import com.synapse.crm.catalogo.domain.planilha.LinhaDaPlanilha;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao.DestinoDaColuna;
import com.synapse.crm.catalogo.domain.planilha.SugestaoDeMapeamento;
import com.synapse.crm.catalogo.domain.planilha.SugestaoDeTipo;

/**
 * Passo 2 (secao 5.1): le so o cabecalho e as primeiras linhas, sugere o mapeamento e o tipo de cada coluna.
 * Trocar de aba refaz a analise e descarta o mapeamento anterior.
 */
@Service
public class AnalisarImportacaoUseCase {

    private final ImportacoesRepositorio importacoes;
    private final ArquivoDaImportacao arquivos;
    private final LeitorDePlanilhas leitor;
    private final ColunaRepositorio colunas;
    private final ParametrosDasPlanilhas parametros;
    private final LeiturasDePlanilhaNaRequisicao leituras;

    public AnalisarImportacaoUseCase(ImportacoesRepositorio importacoes, ArquivoDaImportacao arquivos,
            LeitorDePlanilhas leitor, ColunaRepositorio colunas, ParametrosDasPlanilhas parametros,
            LeiturasDePlanilhaNaRequisicao leituras) {
        this.leituras = leituras;
        this.importacoes = importacoes;
        this.arquivos = arquivos;
        this.leitor = leitor;
        this.colunas = colunas;
        this.parametros = parametros;
    }

    /**
     * @param cabecalho titulos da primeira linha nao vazia; titulo em branco vira "Coluna N"
     * @param amostra ate {@code amostra} linhas de dados, cada uma com a largura do cabecalho
     * @param tiposSugeridos um por coluna do cabecalho, na mesma ordem
     */
    public record Analise(String aba, List<String> cabecalho, List<List<String>> amostra, List<DestinoDaColuna> sugestao,
            List<TipoDeColuna> tiposSugeridos) {}

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    public Analise executar(UUID id, Optional<String> abaPedida) {
        Importacao importacao = ImportacaoEditavel.exigirEditavel(importacoes, id);
        return leituras.ler(importacao.fonte().formato(), () -> analisar(importacao, abaPedida));
    }

    private Analise analisar(Importacao importacao, Optional<String> abaPedida) {
        UUID id = importacao.id();
        try (ArquivoTemporario arquivo = arquivos.baixar(importacao)) {
            String aba = escolherAba(arquivo, importacao, abaPedida);
            List<String> titulos = new ArrayList<>();
            List<LinhaDaPlanilha> amostra = new ArrayList<>();
            arquivos.percorrer(arquivo, importacao.fonte().formato(), Optional.ofNullable(aba),
                    cabecalho -> titulos.addAll(cabecalho.celulas()), linha -> {
                        amostra.add(linha);
                        return amostra.size() < parametros.amostra();
                    });
            if (titulos.isEmpty()) {
                throw new FalhaDoCatalogo(Motivo.PLANILHA_INVALIDA, "A planilha está vazia.", Map.of());
            }
            List<String> cabecalho = nomear(titulos);
            importacoes.registrarAnalise(id, aba, cabecalho);
            return montar(aba, cabecalho, amostra);
        }
    }

    private String escolherAba(ArquivoTemporario arquivo, Importacao importacao, Optional<String> abaPedida) {
        FormatoDePlanilha formato = importacao.fonte().formato();
        if (formato != FormatoDePlanilha.XLSX) {
            return null;
        }
        List<String> abas = leitor.abas(arquivo.caminho(), formato);
        String aba = abaPedida.filter(a -> !a.isBlank()).orElse(abas.isEmpty() ? null : abas.get(0));
        if (aba == null || !abas.contains(aba)) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA, "Aba não encontrada nesta planilha.", Map.of());
        }
        return aba;
    }

    private Analise montar(String aba, List<String> cabecalho, List<LinhaDaPlanilha> linhas) {
        List<List<String>> amostra = linhas.stream()
                .map(l -> IntStream.range(0, cabecalho.size()).mapToObj(l::celula).toList())
                .toList();
        List<Optional<String>> sugestao = SugestaoDeMapeamento.sugerir(cabecalho, this.colunas.todas());
        List<DestinoDaColuna> destinos = IntStream.range(0, cabecalho.size())
                .mapToObj(i -> new DestinoDaColuna(i, sugestao.get(i).orElse(null)))
                .toList();
        List<TipoDeColuna> tipos = IntStream.range(0, cabecalho.size())
                .mapToObj(i -> SugestaoDeTipo.sugerir(amostra.stream().map(l -> l.get(i)).toList()))
                .toList();
        return new Analise(aba, cabecalho, amostra, destinos, tipos);
    }

    private static List<String> nomear(List<String> titulos) {
        return IntStream.range(0, titulos.size())
                .mapToObj(i -> titulos.get(i).isEmpty() ? "Coluna " + (i + 1) : titulos.get(i))
                .toList();
    }
}
