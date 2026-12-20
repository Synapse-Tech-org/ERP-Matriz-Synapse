package com.synapse.crm.catalogo.application.importacao;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.busca.EstadoDaBusca;
import com.synapse.crm.catalogo.application.importacao.ImportacoesRepositorio.Contadores;
import com.synapse.crm.catalogo.application.importacao.ImportacoesRepositorio.Recusa;
import com.synapse.crm.catalogo.application.importacao.ProdutosDaImportacao.ProdutoAlterado;
import com.synapse.crm.catalogo.application.importacao.ProdutosDaImportacao.ProdutoNovo;
import com.synapse.crm.catalogo.application.produto.ContagemEmCache;
import com.synapse.crm.catalogo.application.produto.EventoDoProduto;
import com.synapse.crm.catalogo.application.produto.ProdutoRepositorio;
import com.synapse.crm.catalogo.application.produto.TipoDeEvento;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TextoDeBusca;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.Atualizar;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.Criar;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.Recusar;
import com.synapse.crm.catalogo.domain.planilha.DecisaoDaLinha.SemEfeito;
import com.synapse.crm.catalogo.domain.planilha.ErroDeCelula;
import com.synapse.crm.catalogo.domain.planilha.LinhaDaPlanilha;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.PlanejadorDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.ProdutoDaLinha;
import com.synapse.crm.catalogo.domain.planilha.ProdutoExistente;

/**
 * As transacoes curtas do job de importacao, num bean proprio porque {@code @Transactional} so vale entre beans
 * (licao do AGENTS.md: auto-invocacao). A principal e {@link #gravarLote}: produtos, eventos, recusas,
 * contadores e checkpoint na MESMA transacao — o lote entra inteiro ou nao entra, e reprocessar nao duplica.
 * Eventos pelo mesmo caminho da tela ({@link ProdutoRepositorio#registrar}); cada lote invalida a contagem
 * do menu ({@link ContagemEmCache}).
 * Pool geral (gerente padrao): o catalogo nunca usa conexao do chat.
 */
@Service
public class TransacoesDaImportacao {

    private final ImportacoesRepositorio importacoes;
    private final ProdutosDaImportacao produtos;
    private final ProdutoRepositorio catalogo;
    private final EstadoDaBusca estadoDaBusca;
    private final ContagemEmCache contagem;

    public TransacoesDaImportacao(ImportacoesRepositorio importacoes, ProdutosDaImportacao produtos,
            ProdutoRepositorio catalogo, EstadoDaBusca estadoDaBusca, ContagemEmCache contagem) {
        this.importacoes = importacoes;
        this.produtos = produtos;
        this.catalogo = catalogo;
        this.estadoDaBusca = estadoDaBusca;
        this.contagem = contagem;
    }

    /** O contexto fixo de uma rodada: o que o lote precisa saber da importacao. */
    public record Rodada(Importacao importacao, MapeamentoDaImportacao mapeamento, List<ColunaDoProduto> colunas) {

        public Rodada {
            colunas = List.copyOf(colunas);
        }
    }

    /** Lote de linhas consecutivas e o checkpoint que ele leva. */
    public record Lote(List<LinhaDaPlanilha> linhas, int checkpointEsperado, int novoCheckpoint) {

        public Lote {
            linhas = List.copyOf(linhas);
        }
    }

    /** A outra replica avancou esta importacao (lease vencido no meio do lote): o lote e desfeito. */
    public static final class CheckpointConcorrenteException extends RuntimeException {

        private static final long serialVersionUID = 1L;

        CheckpointConcorrenteException() {
            super("checkpoint da importacao avancou em outra replica", null, false, false);
        }
    }

    @PreAuthorize(AcessoAoCatalogo.SERVICO)
    @Transactional
    public Optional<Importacao> reivindicar(Instant agora, Instant leaseAte) {
        return importacoes.reivindicar(agora, leaseAte);
    }

    /**
     * @param codigosVistos codigos das linhas anteriores do arquivo; recebe os deste lote
     * @return a soma deste lote
     * @throws CheckpointConcorrenteException se outra replica avancou: nada do lote fica gravado
     */
    @PreAuthorize(AcessoAoCatalogo.SERVICO)
    @Transactional
    public Contadores gravarLote(Rodada rodada, Lote lote, Set<String> codigosVistos, Instant agora) {
        Importacao importacao = rodada.importacao();
        List<ProdutoDaLinha> lidas = lote.linhas().stream().map(rodada.mapeamento()::ler).toList();
        Map<String, ProdutoExistente> existentes = produtos.existentesPorCodigo(
                lidas.stream().flatMap(p -> p.codigoComparavel().stream()).distinct().toList());
        List<DecisaoDaLinha> decisoes = new PlanejadorDaImportacao(importacao.id(), importacao.modo(),
                rodada.mapeamento(), rodada.colunas()).planejar(lidas, existentes, codigosVistos);
        int versaoBusca = estadoDaBusca.versaoAtual();
        List<ProdutoNovo> novos = new ArrayList<>();
        List<ProdutoAlterado> alterados = new ArrayList<>();
        List<EventoDoProduto> eventos = new ArrayList<>();
        List<Recusa> recusas = new ArrayList<>();
        Map<Integer, LinhaDaPlanilha> porNumero = lote.linhas().stream()
                .collect(Collectors.toMap(LinhaDaPlanilha::numero, Function.identity()));
        Function<List<ErroDeCelula>, String> motivo = MotivosLegiveis.com(rodada.colunas());
        for (DecisaoDaLinha decisao : decisoes) {
            switch (decisao) {
                case Criar c -> novos.add(novo(c, rodada, versaoBusca));
                case Atualizar a -> {
                    alterados.add(alterado(a, rodada, versaoBusca));
                    eventos.add(EventoDoProduto.daImportacao(a.produtoId(), TipoDeEvento.ALTERADO, importacao.criadoPor(),
                            importacao.id(), a.alteracoes()));
                }
                case Recusar r -> recusas.add(
                        new Recusa(r.linha(), motivo.apply(r.erros()), porNumero.get(r.linha()).celulas()));
                case SemEfeito s -> {
                    // ja aplicada por esta importacao, ou nada muda
                }
            }
        }
        List<ProdutoNovo> inseridos = novos.isEmpty() ? List.of() : produtos.inserir(novos);
        inseridos.forEach(p -> eventos.add(EventoDoProduto.daImportacao(p.id(), TipoDeEvento.CRIADO,
                importacao.criadoPor(), importacao.id(), null)));
        if (!alterados.isEmpty()) {
            produtos.atualizar(alterados);
        }
        catalogo.registrar(eventos);
        contagem.invalidar();
        int recusadas = recusas.isEmpty() ? 0 : importacoes.registrarRecusas(importacao.id(), recusas);
        Contadores soma = new Contadores(lote.linhas().size(), inseridos.size(), alterados.size(), recusadas);
        if (!importacoes.avancar(importacao.id(), lote.checkpointEsperado(), lote.novoCheckpoint(), soma, agora)) {
            throw new CheckpointConcorrenteException();
        }
        return soma;
    }

    private static ProdutoNovo novo(Criar c, Rodada rodada, int versaoBusca) {
        Importacao importacao = rodada.importacao();
        return new ProdutoNovo(UUID.randomUUID(), c.nome(), TextoDeBusca.normalizar(c.nome()), c.codigo(),
                c.valores(), TextoDeBusca.montar(c.nome(), c.codigo(), c.valores(), rodada.colunas()), versaoBusca,
                importacao.id(), c.linha(), importacao.criadoPor());
    }

    private static ProdutoAlterado alterado(Atualizar a, Rodada rodada, int versaoBusca) {
        return new ProdutoAlterado(a.produtoId(), a.nome(), TextoDeBusca.normalizar(a.nome()), a.valores(),
                TextoDeBusca.montar(a.nome(), a.codigo(), a.valores(), rodada.colunas()), versaoBusca,
                rodada.importacao().criadoPor());
    }
}
