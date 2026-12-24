package com.synapse.crm.catalogo.application.importacao;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.ArmazenamentoDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.FlagDoCatalogo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.application.importacao.ImportacoesRepositorio.Contadores;
import com.synapse.crm.catalogo.application.importacao.TransacoesDaImportacao.Lote;
import com.synapse.crm.catalogo.application.importacao.TransacoesDaImportacao.Rodada;
import com.synapse.crm.catalogo.application.planilha.ArquivoTemporario;
import com.synapse.crm.catalogo.application.planilha.ParametrosDasPlanilhas;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.StatusDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.LinhaDaPlanilha;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao;
import com.synapse.crm.catalogo.domain.planilha.MapeamentoDaImportacao.MapeamentoInvalidoException;

/**
 * Uma rodada do job de importacao (desenho, secao 5.3), no molde da finalizacao em massa: reivindica a
 * {@code PROCESSANDO} com lease vencido ({@code SKIP LOCKED}), abre o arquivo em streaming, pula ate
 * {@code linha_checkpoint} e grava lotes de {@code importacao.lote} linhas, cada um numa transacao. Entre lotes:
 * renova o lease, rele o cancelamento e a flag. A rodada devolve o thread do agendador depois de
 * {@code rodada-maxima}; a seguinte (desta ou de outra replica) retoma do checkpoint.
 *
 * <p>Falha inesperada no meio: o lote corrente e desfeito, o lease passa a vencer em {@code espera-apos-falha}
 * e a excecao sobe para o agendador logar com marcador. Planilha ilegivel: {@code FALHOU} com texto legivel.
 * Logs so com {@code importacaoId}, contadores e tipo do erro — nunca celula, nome de arquivo ou URL.
 */
@Service
public class ProcessarImportacaoUseCase {

    private static final Logger log = LoggerFactory.getLogger(ProcessarImportacaoUseCase.class);
    static final String ERRO_DE_LEITURA = "Não foi possível ler esta planilha.";
    static final String ERRO_DE_MAPEAMENTO =
            "Uma coluna mapeada foi desativada ou removida depois da prévia. Refaça a importação.";

    private final TransacoesDaImportacao transacoes;
    private final ImportacoesRepositorio importacoes;
    private final ColunaRepositorio colunas;
    private final ArquivoDaImportacao arquivos;
    private final ArmazenamentoDoCatalogo armazenamento;
    private final FlagDoCatalogo flag;
    private final LimitesDoCatalogo limites;
    private final ParametrosDasPlanilhas parametros;
    private final Clock relogio;

    public ProcessarImportacaoUseCase(TransacoesDaImportacao transacoes, ImportacoesRepositorio importacoes,
            ColunaRepositorio colunas, ArquivoDaImportacao arquivos, ArmazenamentoDoCatalogo armazenamento,
            FlagDoCatalogo flag, LimitesDoCatalogo limites, ParametrosDasPlanilhas parametros, Clock relogio) {
        this.transacoes = transacoes;
        this.importacoes = importacoes;
        this.colunas = colunas;
        this.arquivos = arquivos;
        this.armazenamento = armazenamento;
        this.flag = flag;
        this.limites = limites;
        this.parametros = parametros;
        this.relogio = relogio;
    }

    /** @return linhas gravadas nesta rodada (0 = nada a fazer) */
    @PreAuthorize(AcessoAoCatalogo.SERVICO)
    public int executar() {
        if (!flag.ligada()) {
            return 0;
        }
        Instant agora = Instant.now(relogio);
        Optional<Importacao> reivindicada = transacoes.reivindicar(agora, agora.plus(parametros.lease()));
        if (reivindicada.isEmpty()) {
            return 0;
        }
        Importacao importacao = reivindicada.get();
        try {
            return processar(importacao);
        } catch (FalhaDoCatalogo falha) {
            if (falha.motivo() == Motivo.STORAGE_INDISPONIVEL) {
                adiar(importacao);
                throw falha;
            }
            encerrar(importacao, StatusDaImportacao.FALHOU, falha.detalhe().orElse(ERRO_DE_LEITURA));
            log.warn("Importacao do catalogo falhou: importacaoId={}, motivo={}", importacao.id(), falha.motivo());
            return 0;
        } catch (RuntimeException erro) {
            adiar(importacao);
            throw erro;
        }
    }

    private int processar(Importacao importacao) {
        if (importacao.cancelamentoSolicitado()) {
            encerrar(importacao, StatusDaImportacao.CANCELADA, null);
            return 0;
        }
        List<ColunaDoProduto> colunas = this.colunas.todas();
        MapeamentoDaImportacao mapeamento;
        try {
            mapeamento = MapeamentoDaImportacao.validar(importacao.mapeamento(), importacao.cabecalho().size(),
                    colunas, importacao.modo());
        } catch (MapeamentoInvalidoException e) {
            encerrar(importacao, StatusDaImportacao.FALHOU, ERRO_DE_MAPEAMENTO);
            return 0;
        }
        try (ArquivoTemporario arquivo = arquivos.baixar(importacao)) {
            if (importacao.total() == null) {
                importacoes.definirTotal(importacao.id(), contar(arquivo, importacao));
            }
            Execucao execucao = new Execucao(new Rodada(importacao, mapeamento, colunas));
            arquivos.percorrer(arquivo, importacao, cabecalho -> {}, execucao::receber);
            if (execucao.parada == null) {
                execucao.descarregar();
            }
            execucao.concluir();
            return execucao.gravadas;
        }
    }

    private int contar(ArquivoTemporario arquivo, Importacao importacao) {
        int[] total = {0};
        arquivos.percorrer(arquivo, importacao, cabecalho -> {}, linha -> {
            total[0]++;
            return true;
        });
        return total[0];
    }

    /** Por que a rodada parou antes do fim do arquivo. */
    private enum Parada {
        CANCELADA,
        FLAG_DESLIGADA,
        TEMPO_ESGOTADO
    }

    /** Estado de uma rodada: buffer do lote, checkpoint corrente e codigos ja vistos no arquivo. */
    private final class Execucao {

        private final Rodada rodada;
        private final long prazo;
        private final Set<String> codigosVistos = new HashSet<>();
        private final List<LinhaDaPlanilha> buffer = new ArrayList<>();
        private int checkpoint;
        private int gravadas;
        private Parada parada;

        Execucao(Rodada rodada) {
            this.rodada = rodada;
            this.checkpoint = rodada.importacao().linhaCheckpoint();
            this.prazo = System.nanoTime() + parametros.rodadaMaxima().toNanos();
        }

        boolean receber(LinhaDaPlanilha linha) {
            if (linha.numero() <= rodada.importacao().linhaCheckpoint()) {
                rodada.mapeamento().ler(linha).codigoComparavel().ifPresent(codigosVistos::add);
                return true;
            }
            buffer.add(linha);
            if (buffer.size() < limites.importacao().lote()) {
                return true;
            }
            descarregar();
            parada = motivoParaParar();
            if (parada == null) {
                importacoes.renovarLease(rodada.importacao().id(), Instant.now(relogio).plus(parametros.lease()));
            }
            return parada == null;
        }

        void descarregar() {
            if (buffer.isEmpty()) {
                return;
            }
            int novo = buffer.get(buffer.size() - 1).numero();
            Contadores soma = transacoes.gravarLote(rodada, new Lote(buffer, checkpoint, novo), codigosVistos,
                    Instant.now(relogio));
            checkpoint = novo;
            gravadas += soma.processadas();
            buffer.clear();
        }

        private Parada motivoParaParar() {
            if (importacoes.cancelamentoSolicitado(rodada.importacao().id())) {
                return Parada.CANCELADA;
            }
            if (!flag.ligada()) {
                return Parada.FLAG_DESLIGADA;
            }
            return System.nanoTime() > prazo ? Parada.TEMPO_ESGOTADO : null;
        }

        void concluir() {
            Importacao importacao = rodada.importacao();
            if (parada == Parada.CANCELADA) {
                encerrar(importacao, StatusDaImportacao.CANCELADA, null);
            } else if (parada != null) {
                importacoes.renovarLease(importacao.id(), Instant.now(relogio));
                log.info("Importacao do catalogo pausada: importacaoId={}, linhasNaRodada={}, motivo={}",
                        importacao.id(), gravadas, parada);
            } else {
                encerrar(importacao, StatusDaImportacao.CONCLUIDA, null);
            }
        }
    }

    private void encerrar(Importacao importacao, StatusDaImportacao status, String erro) {
        importacoes.encerrar(importacao.id(), status, erro, Instant.now(relogio));
        try {
            armazenamento.remover(importacao.objeto());
        } catch (RuntimeException e) {
            log.warn("Arquivo da importacao nao removido: importacaoId={}, tipoErro={}", importacao.id(),
                    e.getClass().getSimpleName());
        }
        log.info("Importacao do catalogo encerrada: importacaoId={}, status={}", importacao.id(), status);
    }

    private void adiar(Importacao importacao) {
        try {
            importacoes.renovarLease(importacao.id(), Instant.now(relogio).plus(parametros.esperaAposFalha()));
        } catch (RuntimeException e) {
            log.warn("Lease da importacao nao adiado: importacaoId={}, tipoErro={}", importacao.id(),
                    e.getClass().getSimpleName());
        }
    }
}
