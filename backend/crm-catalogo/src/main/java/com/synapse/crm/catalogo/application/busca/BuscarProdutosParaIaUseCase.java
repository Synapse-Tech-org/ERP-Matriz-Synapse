package com.synapse.crm.catalogo.application.busca;

import java.net.URI;
import java.util.ArrayList;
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
import com.synapse.crm.catalogo.application.ProcessamentoDoCatalogo;
import com.synapse.crm.catalogo.application.UrlsDeFoto;
import com.synapse.crm.catalogo.application.coluna.ColunaRepositorio;
import com.synapse.crm.catalogo.domain.TextoDeBusca;

/**
 * {@code GET /internal/v1/produtos/busca} — caminho principal da IA, meta abaixo de 150 ms (desenho, secao 4.1).
 *
 * <p>Duas fases, para o custo do ranqueamento nao crescer com o catalogo: primeiro os que tem <b>todos</b> os
 * termos (poucos, e os mais relevantes); so se nao encherem o limite, os que tem <b>algum</b> termo, com teto
 * de candidatos ranqueados. Relevancia = soma de {@code word_similarity} de cada termo + 1,0 se a pergunta e
 * o codigo + 0,3 se todos os termos aparecem.
 */
@Service
public class BuscarProdutosParaIaUseCase {

    public static final int MAXIMO_PERGUNTA = 300;

    private final ConsultasDaIa consultas;
    private final ColunaRepositorio colunas;
    private final UrlsDeFoto urls;
    private final LimitesDoCatalogo limites;
    private final ProcessamentoDoCatalogo processamento;

    public BuscarProdutosParaIaUseCase(ConsultasDaIa consultas, ColunaRepositorio colunas, UrlsDeFoto urls,
            LimitesDoCatalogo limites, ProcessamentoDoCatalogo processamento) {
        this.consultas = consultas;
        this.colunas = colunas;
        this.urls = urls;
        this.limites = limites;
        this.processamento = processamento;
    }

    public record ResultadoDaBuscaDeProdutos(List<ColunasParaIa.ColunaParaIa> colunas, List<ProdutoParaIa> itens, String versaoCatalogo) {}

    /** @param fotoUrl variante {@code g}, 1 h; {@code null} sem foto pronta */
    public record ProdutoParaIa(UUID id, String nome, String codigo, Map<String, Object> valores, URI fotoUrl,
            double relevancia) {}

    @PreAuthorize(AcessoAoCatalogo.SERVICO)
    @Transactional(readOnly = true)
    public ResultadoDaBuscaDeProdutos executar(String pergunta, Integer limite) {
        int tamanho = tamanho(limite);
        if (pergunta == null || pergunta.isBlank() || pergunta.length() > MAXIMO_PERGUNTA) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        ColunasParaIa visiveis = ColunasParaIa.de(colunas.todas());
        String versao = VersaoDoCatalogo.de(consultas.estado());
        List<String> termos = TextoDeBusca.termos(pergunta);
        if (termos.isEmpty()) {
            return new ResultadoDaBuscaDeProdutos(visiveis.colunas(), List.of(), versao);
        }
        String q = pergunta.strip();
        List<ConsultasDaIa.Candidato> achados = new ArrayList<>(
                consultas.buscar(termos, q, true, List.of(), Integer.MAX_VALUE, tamanho));
        if (achados.size() < tamanho && termos.size() > 1) {
            List<UUID> jaAchados = achados.stream().map(ConsultasDaIa.Candidato::id).toList();
            achados.addAll(consultas.buscar(termos, q, false, jaAchados, processamento.candidatosDaIa(),
                    tamanho - achados.size()));
        }
        List<ProdutoParaIa> itens = achados.stream().map(c -> new ProdutoParaIa(c.id(), c.nome(), c.codigo(),
                visiveis.filtrar(c.valores()), urls.paraIa(c.miniatura()).orElse(null), arredondar(c.relevancia())))
                .toList();
        return new ResultadoDaBuscaDeProdutos(visiveis.colunas(), itens, versao);
    }

    private int tamanho(Integer limite) {
        if (limite == null) {
            return limites.buscaIa().padrao();
        }
        if (!limites.buscaIa().aceita(limite)) {
            throw new FalhaDoCatalogo(Motivo.ENTRADA_INVALIDA);
        }
        return limite;
    }

    private static double arredondar(double relevancia) {
        return Math.round(relevancia * 1000) / 1000.0;
    }
}
