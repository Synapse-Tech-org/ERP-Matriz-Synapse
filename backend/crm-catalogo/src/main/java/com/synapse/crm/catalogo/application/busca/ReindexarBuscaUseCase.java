package com.synapse.crm.catalogo.application.busca;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FlagDoCatalogo;
import com.synapse.crm.catalogo.application.ProcessamentoDoCatalogo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TextoDeBusca;

/**
 * Uma rodada da reindexacao (desenho, secao 1): recalcula {@code produto.busca} de um lote de produtos com
 * {@code versao_busca} atrasada, numa transacao curta. Idempotente e retomavel — nunca um UPDATE de 100 mil
 * linhas de uma vez. {@code SKIP LOCKED} deixa duas replicas trabalharem em lotes diferentes. Flag desligada →
 * nao faz nada.
 */
@Service
public class ReindexarBuscaUseCase {

    private final ReindexacaoDaBusca reindexacao;
    private final EstadoDaBusca estado;
    private final ColunaRepositorio colunas;
    private final ProcessamentoDoCatalogo processamento;
    private final FlagDoCatalogo flag;

    public ReindexarBuscaUseCase(ReindexacaoDaBusca reindexacao, EstadoDaBusca estado, ColunaRepositorio colunas,
            ProcessamentoDoCatalogo processamento, FlagDoCatalogo flag) {
        this.reindexacao = reindexacao;
        this.estado = estado;
        this.colunas = colunas;
        this.processamento = processamento;
        this.flag = flag;
    }

    /** @return produtos reindexados nesta rodada (0 = em dia) */
    @PreAuthorize(AcessoAoCatalogo.SERVICO)
    @Transactional
    public int executar() {
        if (!flag.ligada()) {
            return 0;
        }
        int versao = estado.versaoAtual();
        List<ReindexacaoDaBusca.Atrasado> atrasados = reindexacao.atrasados(versao, processamento.lote());
        if (atrasados.isEmpty()) {
            return 0;
        }
        List<ColunaDoProduto> todas = colunas.todas();
        Map<UUID, String> buscas = new LinkedHashMap<>();
        atrasados.forEach(p -> buscas.put(p.id(), TextoDeBusca.montar(p.nome(), p.codigo(), p.valores(), todas)));
        reindexacao.gravar(buscas, versao);
        return atrasados.size();
    }
}
