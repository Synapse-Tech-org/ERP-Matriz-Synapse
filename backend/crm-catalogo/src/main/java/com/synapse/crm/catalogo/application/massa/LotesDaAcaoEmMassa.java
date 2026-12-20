package com.synapse.crm.catalogo.application.massa;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.ProcessamentoDoCatalogo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.application.produto.CriterioDeProdutos;
import com.synapse.crm.catalogo.application.produto.ProdutoRepositorio;

/**
 * As transacoes do job, num bean separado de quem as chama (chamada externa pelo proxy — auto-invocacao nao
 * abriria transacao). Cada lote e uma transacao: produtos, eventos e progresso gravam juntos, e uma queda no
 * meio refaz o lote inteiro (a acao e idempotente: so muda quem ainda nao esta no estado pedido).
 */
@Component
class LotesDaAcaoEmMassa {

    private static final Logger log = LoggerFactory.getLogger(LotesDaAcaoEmMassa.class);

    private final AcaoEmMassaRepositorio acoes;
    private final ProdutoRepositorio produtos;
    private final ColunaRepositorio colunas;
    private final AplicacaoDaAcao aplicacao;
    private final ProcessamentoDoCatalogo processamento;

    LotesDaAcaoEmMassa(AcaoEmMassaRepositorio acoes, ProdutoRepositorio produtos, ColunaRepositorio colunas,
            AplicacaoDaAcao aplicacao, ProcessamentoDoCatalogo processamento) {
        this.acoes = acoes;
        this.produtos = produtos;
        this.colunas = colunas;
        this.aplicacao = aplicacao;
        this.processamento = processamento;
    }

    @Transactional
    public Optional<AcaoAgendada> reivindicar() {
        return acoes.reivindicar(processamento.lease());
    }

    /** @return quantos produtos o lote leu (0 = a acao terminou ou falhou) */
    @Transactional
    public int processar(AcaoAgendada acao) {
        CriterioDeProdutos criterio;
        try {
            criterio = acao.filtro().resolver(colunas.todas());
        } catch (FalhaDoCatalogo filtroQueNaoValeMais) {
            log.warn("Acao em massa do catalogo falhou: acaoId={}, motivo={}", acao.id(), filtroQueNaoValeMais.motivo());
            acoes.falhar(acao.id());
            return 0;
        }
        int lote = processamento.lote();
        List<UUID> ids = produtos.idsQueCasam(criterio, acao.cursor(), lote);
        aplicacao.aplicar(acao.acao(), ids, acao.criadoPor());
        UUID cursor = ids.isEmpty() ? acao.cursor() : ids.getLast();
        boolean concluida = ids.size() < lote;
        acoes.avancar(acao.id(), cursor, acao.processadas() + ids.size(), concluida);
        if (concluida) {
            log.info("Acao em massa do catalogo concluida: acaoId={}, processadas={}", acao.id(),
                    acao.processadas() + ids.size());
        }
        return ids.size();
    }
}
