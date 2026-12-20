package com.synapse.crm.catalogo.application.exportacao;

import java.io.OutputStream;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.FlagDoCatalogo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.application.planilha.ArquivoTemporario;
import com.synapse.crm.catalogo.application.planilha.EscritorDePlanilhas;
import com.synapse.crm.catalogo.application.planilha.EscritorDePlanilhas.Gravador;
import com.synapse.crm.catalogo.application.planilha.ParametrosDasPlanilhas;
import com.synapse.crm.catalogo.application.produto.CriterioDeProdutos;
import com.synapse.crm.catalogo.application.produto.CursorDaLista;
import com.synapse.crm.catalogo.application.produto.OrdemDaLista;
import com.synapse.crm.catalogo.application.produto.ProdutoGravado;
import com.synapse.crm.catalogo.application.produto.ProdutoRepositorio;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TipoDeColuna;

/**
 * Uma rodada do job de exportacao (secao 3.5): primeiro esquece os arquivos vencidos (24 h), depois reivindica
 * uma exportacao pendente (lease, {@code SKIP LOCKED}) e gera o arquivo inteiro num arquivo local — paginas de
 * {@code pagina-da-exportacao} produtos por keyset {@code (nome_ordem, id)}, cada uma numa leitura curta — e o
 * envia ao storage. Colunas: Nome, Codigo, as ativas na ordem da tela, Ativo.
 *
 * <p>Os produtos saem da mesma consulta da lista ({@link ProdutoRepositorio#listar}, ordem por nome) com o
 * filtro gravado resolvido contra as colunas atuais: coluna do filtro que deixou de ser filtravel → {@code FALHOU}.
 */
@Service
public class ProcessarExportacaoUseCase {

    private static final Logger log = LoggerFactory.getLogger(ProcessarExportacaoUseCase.class);
    static final String ERRO = "Não foi possível gerar o arquivo. Tente de novo.";
    static final String SIM = "Sim";
    static final String NAO = "Não";
    private static final int EXPIRADAS_POR_RODADA = 50;

    private final ExportacoesRepositorio exportacoes;
    private final ColunaRepositorio colunas;
    private final ProdutoRepositorio produtos;
    private final EscritorDePlanilhas escritor;
    private final ArmazenamentoDoCatalogo armazenamento;
    private final FlagDoCatalogo flag;
    private final ParametrosDasPlanilhas parametros;
    private final Clock relogio;

    public ProcessarExportacaoUseCase(ExportacoesRepositorio exportacoes, ColunaRepositorio colunas,
            ProdutoRepositorio produtos, EscritorDePlanilhas escritor,
            ArmazenamentoDoCatalogo armazenamento, FlagDoCatalogo flag, ParametrosDasPlanilhas parametros,
            Clock relogio) {
        this.exportacoes = exportacoes;
        this.colunas = colunas;
        this.produtos = produtos;
        this.escritor = escritor;
        this.armazenamento = armazenamento;
        this.flag = flag;
        this.parametros = parametros;
        this.relogio = relogio;
    }

    /** @return produtos exportados nesta rodada */
    @PreAuthorize(AcessoAoCatalogo.SERVICO)
    public int executar() {
        if (!flag.ligada()) {
            return 0;
        }
        esquecerVencidas();
        Instant agora = Instant.now(relogio);
        Optional<Exportacao> reivindicada = exportacoes.reivindicar(agora, agora.plus(parametros.lease()));
        if (reivindicada.isEmpty()) {
            return 0;
        }
        Exportacao exportacao = reivindicada.get();
        try {
            return gerar(exportacao);
        } catch (FalhaDoCatalogo falha) {
            if (falha.motivo() == Motivo.STORAGE_INDISPONIVEL) {
                exportacoes.adiar(exportacao.id(), Instant.now(relogio).plus(parametros.esperaAposFalha()));
                throw falha;
            }
            return falhar(exportacao, falha);
        } catch (RuntimeException erro) {
            return falhar(exportacao, erro);
        }
    }

    private int gerar(Exportacao exportacao) {
        List<ColunaDoProduto> todas = this.colunas.todas();
        CriterioDeProdutos criterio = exportacao.filtro().resolver(todas);
        List<ColunaDoProduto> colunas = todas.stream()
                .sorted(Comparator.comparingInt(ColunaDoProduto::ordem))
                .toList();
        List<ColunaDoProduto> deValores = colunas.stream().filter(ColunaDoProduto::guardaValor).toList();
        int total = Math.toIntExact(produtos.contarQueCasam(criterio, Integer.MAX_VALUE));
        exportacoes.registrarTotal(exportacao.id(), total);
        int processadas = 0;
        try (ArquivoTemporario arquivo = ArquivoTemporario.criar()) {
            try (OutputStream saida = arquivo.escrever();
                    Gravador gravador = escritor.abrir(exportacao.formato(), saida, cabecalho(colunas, deValores))) {
                CursorDaLista apos = null;
                for (List<ProdutoGravado> pagina = proxima(criterio, apos); !pagina.isEmpty();
                        pagina = proxima(criterio, apos)) {
                    pagina.forEach(p -> gravador.linha(linha(p, deValores)));
                    processadas += pagina.size();
                    apos = CursorDaLista.apos(OrdemDaLista.NOME, pagina.getLast());
                    exportacoes.registrarProgresso(exportacao.id(), processadas,
                            Instant.now(relogio).plus(parametros.lease()));
                }
            } catch (java.io.IOException e) {
                throw new UncheckedIOException(e);
            }
            String objeto = "exportacoes/" + exportacao.id() + "/produtos." + exportacao.formato().extensao();
            armazenamento.salvar(arquivo.abrir(), arquivo.tamanho(), objeto, exportacao.formato().contentType());
            exportacoes.concluir(exportacao.id(), objeto, Instant.now(relogio));
        }
        log.info("Exportacao do catalogo concluida: exportacaoId={}, produtos={}", exportacao.id(), processadas);
        return processadas;
    }

    /** @param apos {@code null} na primeira pagina */
    private List<ProdutoGravado> proxima(CriterioDeProdutos criterio, CursorDaLista apos) {
        return produtos.listar(criterio, OrdemDaLista.NOME, apos, parametros.paginaDaExportacao());
    }

    private static List<String> cabecalho(List<ColunaDoProduto> colunas, List<ColunaDoProduto> deValores) {
        List<String> cabecalho = new ArrayList<>();
        cabecalho.add(rotulo(colunas, ColunaDoProduto.CHAVE_NOME, "Nome"));
        cabecalho.add(rotulo(colunas, ColunaDoProduto.CHAVE_CODIGO, "Código"));
        deValores.forEach(c -> cabecalho.add(c.rotulo()));
        cabecalho.add("Ativo");
        return cabecalho;
    }

    private static String rotulo(List<ColunaDoProduto> colunas, String chave, String padrao) {
        return colunas.stream().filter(c -> c.chave().equals(chave)).map(ColunaDoProduto::rotulo).findFirst()
                .orElse(padrao);
    }

    private static List<Object> linha(ProdutoGravado produto,List<ColunaDoProduto> deValores) {
        List<Object> celulas = new ArrayList<>(deValores.size() + 3);
        celulas.add(produto.nome());
        celulas.add(produto.codigo());
        deValores.forEach(c -> celulas.add(celula(c.tipo(), produto.valores().get(c.chave()))));
        celulas.add(produto.ativo() ? SIM : NAO);
        return celulas;
    }

    /** Numero fica numero (a planilha soma); sim/nao vira texto; o resto, texto. */
    static Object celula(TipoDeColuna tipo, Object valor) {
        if (valor == null) {
            return null;
        }
        if ((tipo == TipoDeColuna.NUMERO || tipo == TipoDeColuna.MOEDA) && valor instanceof Number n) {
            BigDecimal numero = new BigDecimal(n.toString());
            return tipo == TipoDeColuna.MOEDA ? numero.setScale(2, java.math.RoundingMode.HALF_UP) : numero;
        }
        if (valor instanceof Boolean b) {
            return b ? SIM : NAO;
        }
        return valor.toString();
    }

    private int falhar(Exportacao exportacao, RuntimeException erro) {
        exportacoes.falhar(exportacao.id(), ERRO, Instant.now(relogio));
        log.warn("Exportacao do catalogo falhou: exportacaoId={}, tipoErro={}", exportacao.id(),
                erro.getClass().getSimpleName());
        return 0;
    }

    private void esquecerVencidas() {
        Instant limite = Instant.now(relogio).minus(parametros.validadeDaExportacao());
        for (Exportacao vencida : exportacoes.expiradas(limite, EXPIRADAS_POR_RODADA)) {
            armazenamento.remover(vencida.objeto());
            exportacoes.esquecerArquivo(vencida.id());
        }
    }
}
