package com.synapse.crm.catalogo.infrastructure.persistencia;

import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;

import javax.sql.DataSource;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.importacao.ProdutosDaImportacao;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.OrigemDoProduto;
import com.synapse.crm.catalogo.domain.planilha.ProdutoExistente;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Upsert em lote da importacao, no pool geral. {@code INSERT ... ON CONFLICT (importacao_id, importacao_linha)
 * DO NOTHING} e a ultima barreira contra duplicar numa repeticao do lote; a primeira e o checkpoint gravado na
 * mesma transacao. Todo UPDATE: {@code versao + 1}, {@code atualizado_em = now()} (desenho, secao 2).
 */
@Repository
@Transactional
class ProdutosDaImportacaoJdbc implements ProdutosDaImportacao {

    private static final String SQL_EXISTENTES = "SELECT id, nome, codigo, valores::text AS valores, origem,"
            + " importacao_id, importacao_linha FROM produto"
            + " WHERE upper(codigo) IN (:codigos) AND codigo IS NOT NULL AND excluido_em IS NULL";

    private static final String SQL_INSERIR = "INSERT INTO produto (id, nome, nome_ordem, codigo, valores, busca,"
            + " versao_busca, origem, importacao_id, importacao_linha, criado_por, atualizado_por)"
            + " VALUES (?, ?, ?, ?, CAST(? AS jsonb), ?, ?, 'IMPORTACAO', ?, ?, ?, ?)"
            + " ON CONFLICT (importacao_id, importacao_linha) WHERE importacao_id IS NOT NULL DO NOTHING";

    private static final String SQL_ATUALIZAR = "UPDATE produto SET nome = ?, nome_ordem = ?, valores = CAST(? AS jsonb),"
            + " busca = ?, versao_busca = ?, versao = versao + 1, atualizado_em = now(), atualizado_por = ?"
            + " WHERE id = ? AND excluido_em IS NULL";

    private static final String SQL_EVENTO = "INSERT INTO produto_evento (produto_id, tipo, origem, ator_id,"
            + " importacao_id, alteracoes) VALUES (?, ?, 'IMPORTACAO', ?, ?, CAST(? AS jsonb))";

    private final NamedParameterJdbcTemplate jdbc;
    private final JsonDoCatalogo json;

    ProdutosDaImportacaoJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral, ObjectMapper mapper) {
        this.jdbc = new NamedParameterJdbcTemplate(new JdbcTemplate(geral));
        this.json = new JsonDoCatalogo(mapper);
    }

    @Override
    @Transactional(readOnly = true)
    public List<ColunaDoProduto> colunas() {
        return ColunasDoCatalogoJdbc.todas(jdbc, json);
    }

    @Override
    @Transactional(readOnly = true)
    public int versaoDaBusca() {
        Integer versao = jdbc.queryForObject("SELECT versao_busca FROM catalogo_estado", new MapSqlParameterSource(),
                Integer.class);
        return versao == null ? 1 : versao;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String, ProdutoExistente> existentesPorCodigo(Collection<String> codigos) {
        if (codigos.isEmpty()) {
            return Map.of();
        }
        return jdbc.query(SQL_EXISTENTES, new MapSqlParameterSource("codigos", List.copyOf(codigos)), (rs, n) ->
                new ProdutoExistente(
                        rs.getObject("id", UUID.class),
                        rs.getString("nome"),
                        rs.getString("codigo"),
                        json.mapa(rs.getString("valores")),
                        OrigemDoProduto.valueOf(rs.getString("origem")),
                        rs.getObject("importacao_id", UUID.class),
                        (Integer) rs.getObject("importacao_linha")))
                .stream()
                .collect(Collectors.toMap(p -> p.codigo().toUpperCase(Locale.ROOT), Function.identity(),
                        (a, b) -> a));
    }

    @Override
    public List<ProdutoNovo> inserir(List<ProdutoNovo> produtos) {
        int[] contagens = jdbc.getJdbcTemplate().batchUpdate(SQL_INSERIR, produtos, produtos.size(), (ps, p) -> {
            ps.setObject(1, p.id());
            ps.setString(2, p.nome());
            ps.setString(3, p.nomeOrdem());
            ps.setString(4, p.codigo());
            ps.setString(5, json.escrever(p.valores()));
            ps.setString(6, p.busca());
            ps.setInt(7, p.versaoBusca());
            ps.setObject(8, p.importacaoId());
            ps.setInt(9, p.linha());
            ps.setObject(10, p.criadoPor());
            ps.setObject(11, p.criadoPor());
        })[0];
        return IntStream.range(0, produtos.size()).filter(i -> contagens[i] != 0).mapToObj(produtos::get).toList();
    }

    @Override
    public void atualizar(List<ProdutoAlterado> produtos) {
        jdbc.getJdbcTemplate().batchUpdate(SQL_ATUALIZAR, produtos, produtos.size(), (ps, p) -> {
            ps.setString(1, p.nome());
            ps.setString(2, p.nomeOrdem());
            ps.setString(3, json.escrever(p.valores()));
            ps.setString(4, p.busca());
            ps.setInt(5, p.versaoBusca());
            ps.setObject(6, p.atualizadoPor());
            ps.setObject(7, p.id());
        });
    }

    @Override
    public void registrarEventos(List<EventoDeImportacao> eventos) {
        jdbc.getJdbcTemplate().batchUpdate(SQL_EVENTO, eventos, eventos.size(), (ps, e) -> {
            ps.setObject(1, e.produtoId());
            ps.setString(2, e.tipo());
            ps.setObject(3, e.atorId());
            ps.setObject(4, e.importacaoId());
            ps.setString(5, e.alteracoes() == null ? null : json.escrever(e.alteracoes()));
        });
    }
}
