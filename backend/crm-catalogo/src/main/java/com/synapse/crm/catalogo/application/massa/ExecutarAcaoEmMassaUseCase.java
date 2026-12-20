package com.synapse.crm.catalogo.application.massa;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.application.produto.CriterioDeProdutos;
import com.synapse.crm.catalogo.application.produto.FiltroDeProdutos;
import com.synapse.crm.catalogo.application.produto.ProdutoRepositorio;
import com.synapse.crm.sharedkernel.auditoria.Auditable;
import com.synapse.crm.sharedkernel.identidade.UsuarioContext;

/**
 * {@code POST /produtos/acoes} (desenho, secao 3.2). Por {@code ids} (ate o limite sincrono) ou por
 * {@code filtro} — o mesmo da lista. Ate o limite casando, aplica na hora; acima, agenda um job que processa em
 * lotes por keyset e responde 202 com o id para acompanhar.
 */
@Service
public class ExecutarAcaoEmMassaUseCase {

    private final AcaoEmMassaRepositorio acoes;
    private final ProdutoRepositorio produtos;
    private final ColunaRepositorio colunas;
    private final AplicacaoDaAcao aplicacao;
    private final LimitesDoCatalogo limites;
    private final UsuarioContext usuario;

    ExecutarAcaoEmMassaUseCase(AcaoEmMassaRepositorio acoes, ProdutoRepositorio produtos, ColunaRepositorio colunas,
            AplicacaoDaAcao aplicacao, LimitesDoCatalogo limites, UsuarioContext usuario) {
        this.acoes = acoes;
        this.produtos = produtos;
        this.colunas = colunas;
        this.aplicacao = aplicacao;
        this.limites = limites;
        this.usuario = usuario;
    }

    /** @param ids xor {@code filtro} */
    public record PedidoDeAcaoEmMassa(AcaoEmMassa acao, List<UUID> ids, Map<String, Object> filtro) {}

    /** 200 com {@code afetados} ou 202 com o job. */
    public sealed interface ResultadoDaAcaoEmMassa {

        record AcaoEmMassaAplicada(int afetados) implements ResultadoDaAcaoEmMassa {}

        record AcaoEmMassaAgendada(UUID id, String status, long total) implements ResultadoDaAcaoEmMassa {}
    }

    @PreAuthorize(AcessoAoCatalogo.ESCREVER)
    @Transactional
    @Auditable(acao = "ACAO_EM_MASSA_PRODUTOS", entidadeTipo = "ACAO_EM_MASSA_PRODUTOS", capturarDados = false)
    public ResultadoDaAcaoEmMassa executar(PedidoDeAcaoEmMassa pedido) {
        if (pedido.acao() == null || (pedido.ids() == null) == (pedido.filtro() == null)) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        UUID ator = usuario.atual().id();
        int limite = limites.acaoEmMassaSincrona();
        if (pedido.ids() != null) {
            if (pedido.ids().size() > limite || pedido.ids().contains(null)) {
                throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
            }
            return new ResultadoDaAcaoEmMassa.AcaoEmMassaAplicada(aplicacao.aplicar(pedido.acao(), new LinkedHashSet<>(pedido.ids()), ator));
        }
        FiltroDeProdutos filtro = FiltroDeProdutos.deMapa(pedido.filtro());
        CriterioDeProdutos criterio = filtro.resolver(colunas.todas());
        if (produtos.contarQueCasam(criterio, limite + 1L) <= limite) {
            List<UUID> ids = produtos.idsQueCasam(criterio, null, limite);
            return new ResultadoDaAcaoEmMassa.AcaoEmMassaAplicada(aplicacao.aplicar(pedido.acao(), ids, ator));
        }
        long total = produtos.contarQueCasam(criterio, Long.MAX_VALUE);
        UUID id = acoes.agendar(pedido.acao(), filtro, total, ator);
        return new ResultadoDaAcaoEmMassa.AcaoEmMassaAgendada(id, "PENDENTE", total);
    }
}
