package com.synapse.crm.catalogo.application.busca;

import java.net.URI;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.AcessoAoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.LimitesDoCatalogo;
import com.synapse.crm.catalogo.application.UrlsDeFoto;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;

/**
 * {@code GET /internal/v1/produtos/ativos?desde=&limite=} — copia local do catalogo na Automacao (desenho,
 * secao 4.2). O {@code ETag} combina o estado do catalogo com o pedido: o mesmo pedido sobre o mesmo catalogo
 * responde 304 sem ler nenhum produto.
 */
@Service
public class SincronizarProdutosUseCase {

    private final ConsultasDaIa consultas;
    private final ColunaRepositorio colunas;
    private final UrlsDeFoto urls;
    private final LimitesDoCatalogo limites;

    public SincronizarProdutosUseCase(ConsultasDaIa consultas, ColunaRepositorio colunas, UrlsDeFoto urls,
            LimitesDoCatalogo limites) {
        this.consultas = consultas;
        this.colunas = colunas;
        this.urls = urls;
        this.limites = limites;
    }

    /** @param pagina {@code null} quando o {@code If-None-Match} bateu (304) */
    public record Resposta(String etag, PaginaDeProdutosSincronizados pagina) {}

    /** @param proximo guarde e mande como {@code desde} na proxima chamada; nunca {@code null} */
    public record PaginaDeProdutosSincronizados(List<ColunasParaIa.ColunaParaIa> colunas, List<ProdutoSincronizado> itens, String proximo, boolean fim,
            String versaoCatalogo) {}

    /** Ativo: todos os campos. Desativado ou excluido (so no incremental): {@code {"id","removido":true}}. */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record ProdutoSincronizado(UUID id, Boolean removido, String nome, String codigo, Map<String, Object> valores,
            URI fotoUrl, Instant atualizadoEm) {

        static ProdutoSincronizado removido(UUID id) {
            return new ProdutoSincronizado(id, true, null, null, null, null, null);
        }
    }

    @PreAuthorize(AcessoAoCatalogo.SERVICO)
    @Transactional(readOnly = true)
    public Resposta executar(String desde, Integer limite, String seNaoCorresponder) {
        int tamanho = tamanho(limite);
        CursorDeSincronizacao cursor = desde == null || desde.isBlank()
                ? CursorDeSincronizacao.retrato()
                : CursorDeSincronizacao.decodificar(desde);
        ConsultasDaIa.EstadoDoCatalogo estado = consultas.estado();
        String etag = VersaoDoCatalogo.de(estado, cursor.codificar(), Integer.toString(tamanho));
        if (etag.equals(seNaoCorresponder)) {
            return new Resposta(etag, null);
        }
        ColunasParaIa visiveis = ColunasParaIa.de(colunas.todas());
        List<ConsultasDaIa.Alterado> lidos =
                consultas.alterados(cursor.instante(), cursor.apos(), !cursor.incremental(), tamanho + 1);
        boolean haMais = lidos.size() > tamanho;
        List<ConsultasDaIa.Alterado> pagina = haMais ? lidos.subList(0, tamanho) : lidos;
        List<ProdutoSincronizado> itens = pagina.stream().map(a -> item(a, visiveis)).toList();
        String proximo = proximo(cursor, pagina, haMais, estado.agora()).codificar();
        return new Resposta(etag, new PaginaDeProdutosSincronizados(visiveis.colunas(), itens, proximo, !haMais, VersaoDoCatalogo.de(estado)));
    }

    private static CursorDeSincronizacao proximo(CursorDeSincronizacao cursor, List<ConsultasDaIa.Alterado> pagina,
            boolean haMais, Instant agoraNoBanco) {
        if (pagina.isEmpty()) {
            return cursor.incremental() ? cursor : CursorDeSincronizacao.incrementalComFolga(agoraNoBanco);
        }
        ConsultasDaIa.Alterado ultimo = pagina.getLast();
        return haMais
                ? cursor.seguinte(ultimo.atualizadoEm(), ultimo.id())
                : CursorDeSincronizacao.incrementalComFolga(ultimo.atualizadoEm());
    }

    private ProdutoSincronizado item(ConsultasDaIa.Alterado alterado, ColunasParaIa visiveis) {
        if (!alterado.ativo() || alterado.excluido()) {
            return ProdutoSincronizado.removido(alterado.id());
        }
        return new ProdutoSincronizado(alterado.id(), null, alterado.nome(), alterado.codigo(), visiveis.filtrar(alterado.valores()),
                urls.paraIa(alterado.miniatura()).orElse(null), alterado.atualizadoEm());
    }

    private int tamanho(Integer limite) {
        if (limite == null) {
            return limites.sincronizacao().padrao();
        }
        if (!limites.sincronizacao().aceita(limite)) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        return limite;
    }
}
