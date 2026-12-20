package com.synapse.crm.catalogo.infrastructure.persistencia;

import static com.synapse.crm.catalogo.infrastructure.persistencia.SqlDoCatalogo.instante;
import static com.synapse.crm.catalogo.infrastructure.persistencia.SqlDoCatalogo.uuid;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Supplier;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.core.namedparam.SqlParameterSource;
import org.springframework.stereotype.Repository;

import com.synapse.crm.catalogo.application.FalhaDoCatalogo;
import com.synapse.crm.catalogo.application.FalhaDoCatalogo.Motivo;
import com.synapse.crm.catalogo.application.produto.ContagemDeProdutos;
import com.synapse.crm.catalogo.application.produto.CriterioDeProdutos;
import com.synapse.crm.catalogo.application.produto.CursorDaLista;
import com.synapse.crm.catalogo.application.produto.DadosDoProduto;
import com.synapse.crm.catalogo.application.produto.EventoDoProduto;
import com.synapse.crm.catalogo.application.produto.OrdemDaLista;
import com.synapse.crm.catalogo.application.produto.ProdutoGravado;
import com.synapse.crm.catalogo.application.produto.ProdutoRepositorio;
import com.synapse.crm.catalogo.application.produto.TipoDeEvento;
import com.synapse.crm.catalogo.domain.OrigemDoProduto;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Produtos no pool geral (Bulkhead: o catalogo nunca disputa conexao com o chat). A lista e keyset sobre os
 * indices da V150 ({@code ix_produto_lista_*}); nenhuma consulta le {@code busca} de volta.
 */
@Repository
class ProdutoRepositorioJdbc implements ProdutoRepositorio {

    private static final String SELECT = """
            SELECT p.id, p.nome, p.nome_ordem, p.codigo, p.valores::text AS valores, p.ativo, p.origem, p.versao,
                   p.atualizado_em, p.excluido_em, i.miniaturas->>'p' AS miniatura
              FROM produto p""" + SqlDoCatalogo.JUNTAR_IMAGEM;
    private static final String TOCAR = "versao = versao + 1, atualizado_em = now(), atualizado_por = :ator";

    private final NamedParameterJdbcTemplate jdbc;
    private final JsonDoCatalogo json;

    ProdutoRepositorioJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral, JsonDoCatalogo json) {
        this.jdbc = SqlDoCatalogo.jdbc(geral);
        this.json = json;
    }

    @Override
    public List<ProdutoGravado> listar(CriterioDeProdutos criterio, OrdemDaLista ordem, CursorDaLista apos,
            int limite) {
        MapSqlParameterSource parametros = new MapSqlParameterSource("limite", limite);
        String chave = ordem.porNome() ? "(p.nome_ordem, p.id)" : "(p.atualizado_em, p.id)";
        String sentido = ordem.decrescente() ? " DESC" : "";
        StringBuilder sql = new StringBuilder(SELECT).append(" WHERE").append(SqlDoCatalogo.onde(criterio, parametros, json));
        if (apos != null) {
            sql.append(" AND ").append(chave).append(ordem.decrescente() ? " < " : " > ").append("(:valor, :id)");
            parametros.addValue("valor", ordem.porNome() ? apos.valor() : instante(apos.instante()))
                    .addValue("id", apos.id());
        }
        String coluna = ordem.porNome() ? "p.nome_ordem" : "p.atualizado_em";
        sql.append(" ORDER BY ").append(coluna).append(sentido).append(", p.id").append(sentido).append(" LIMIT :limite");
        return jdbc.query(sql.toString(), parametros, this::produto);
    }

    @Override
    public ContagemDeProdutos contar() {
        return jdbc.queryForObject(
                "SELECT count(*) AS total, count(*) FILTER (WHERE ativo) AS ativos FROM produto WHERE excluido_em IS NULL",
                new MapSqlParameterSource(),
                (rs, n) -> new ContagemDeProdutos(rs.getLong("total"), rs.getLong("ativos")));
    }

    @Override
    public Optional<ProdutoGravado> buscar(UUID id) {
        return jdbc.query(SELECT + " WHERE p.id = :id", new MapSqlParameterSource("id", id), this::produto)
                .stream().findFirst();
    }

    @Override
    public ProdutoGravado inserir(DadosDoProduto dados, UUID ator) {
        UUID id = semCodigoRepetido(() -> jdbc.queryForObject("""
                INSERT INTO produto (nome, nome_ordem, codigo, valores, busca, versao_busca, ativo, origem,
                                     criado_por, atualizado_por)
                VALUES (:nome, :nomeOrdem, :codigo, CAST(:valores AS jsonb), :busca, :versaoBusca, :ativo, 'MANUAL',
                        :ator, :ator)
                RETURNING id""", dados(dados, ator), UUID.class));
        return buscar(id).orElseThrow();
    }

    @Override
    public Optional<ProdutoGravado> atualizar(UUID id, int versao, DadosDoProduto dados, UUID ator) {
        MapSqlParameterSource parametros = dados(dados, ator).addValue("id", id).addValue("versao", versao);
        int linhas = semCodigoRepetido(() -> jdbc.update("""
                UPDATE produto SET nome = :nome, nome_ordem = :nomeOrdem, codigo = :codigo,
                       valores = CAST(:valores AS jsonb), busca = :busca, versao_busca = :versaoBusca, ativo = :ativo,
                """ + TOCAR + " WHERE id = :id AND versao = :versao AND excluido_em IS NULL", parametros));
        return linhas == 0 ? Optional.empty() : buscar(id);
    }

    @Override
    public Optional<ProdutoGravado> definirAtivo(UUID id, int versao, boolean ativo, UUID ator) {
        int linhas = jdbc.update("UPDATE produto SET ativo = :ativo, " + TOCAR
                        + " WHERE id = :id AND versao = :versao AND excluido_em IS NULL",
                new MapSqlParameterSource("id", id).addValue("versao", versao).addValue("ativo", ativo)
                        .addValue("ator", ator));
        return linhas == 0 ? Optional.empty() : buscar(id);
    }

    @Override
    public boolean excluir(UUID id, UUID ator) {
        return jdbc.update("UPDATE produto SET excluido_em = now(), " + TOCAR + " WHERE id = :id AND excluido_em IS NULL",
                new MapSqlParameterSource("id", id).addValue("ator", ator)) > 0;
    }

    @Override
    public boolean restaurar(UUID id, UUID ator) {
        return semCodigoRepetido(() -> jdbc.update(
                "UPDATE produto SET excluido_em = NULL, " + TOCAR + " WHERE id = :id AND excluido_em IS NOT NULL",
                new MapSqlParameterSource("id", id).addValue("ator", ator))) > 0;
    }

    @Override
    public void registrar(List<EventoDoProduto> eventos) {
        if (eventos.isEmpty()) {
            return;
        }
        SqlParameterSource[] lote = eventos.stream().map(e -> new MapSqlParameterSource()
                        .addValue("produto", e.produtoId())
                        .addValue("tipo", e.tipo().name())
                        .addValue("origem", e.origem().name())
                        .addValue("ator", e.atorId())
                        .addValue("importacao", e.importacaoId())
                        .addValue("alteracoes", e.alteracoes() == null ? null : json.escrever(e.alteracoes())))
                .toArray(SqlParameterSource[]::new);
        jdbc.batchUpdate("""
                INSERT INTO produto_evento (produto_id, tipo, origem, ator_id, importacao_id, alteracoes)
                VALUES (:produto, :tipo, :origem, :ator, :importacao, CAST(:alteracoes AS jsonb))""", lote);
    }

    @Override
    public List<EventoDoProduto> eventos(UUID produtoId, int limite) {
        return jdbc.query("""
                SELECT id, produto_id, tipo, origem, ator_id, importacao_id, alteracoes::text AS alteracoes, criado_em
                  FROM produto_evento WHERE produto_id = :produto ORDER BY criado_em DESC, id DESC LIMIT :limite""",
                new MapSqlParameterSource("produto", produtoId).addValue("limite", limite),
                (rs, n) -> new EventoDoProduto(rs.getLong("id"), uuid(rs, "produto_id"),
                        TipoDeEvento.valueOf(rs.getString("tipo")), OrigemDoProduto.valueOf(rs.getString("origem")),
                        uuid(rs, "ator_id"), uuid(rs, "importacao_id"), json.mapa(rs.getString("alteracoes")),
                        instante(rs, "criado_em")));
    }

    @Override
    public List<UUID> idsQueCasam(CriterioDeProdutos criterio, UUID apos, int limite) {
        MapSqlParameterSource parametros = new MapSqlParameterSource("limite", limite);
        StringBuilder sql = new StringBuilder("SELECT p.id FROM produto p WHERE")
                .append(SqlDoCatalogo.onde(criterio, parametros, json));
        if (apos != null) {
            sql.append(" AND p.id > :apos");
            parametros.addValue("apos", apos);
        }
        sql.append(" ORDER BY p.id LIMIT :limite");
        return jdbc.queryForList(sql.toString(), parametros, UUID.class);
    }

    @Override
    public long contarQueCasam(CriterioDeProdutos criterio, long teto) {
        MapSqlParameterSource parametros = new MapSqlParameterSource("teto", teto);
        String sql = "SELECT count(*) FROM (SELECT 1 FROM produto p WHERE" + SqlDoCatalogo.onde(criterio, parametros, json)
                + " LIMIT :teto) casam";
        Long total = jdbc.queryForObject(sql, parametros, Long.class);
        return total == null ? 0 : total;
    }

    private MapSqlParameterSource dados(DadosDoProduto dados, UUID ator) {
        return new MapSqlParameterSource()
                .addValue("nome", dados.nome())
                .addValue("nomeOrdem", dados.nomeOrdem())
                .addValue("codigo", dados.codigo())
                .addValue("valores", json.escrever(dados.valores()))
                .addValue("busca", dados.busca())
                .addValue("versaoBusca", dados.versaoBusca())
                .addValue("ativo", dados.ativo())
                .addValue("ator", ator);
    }

    private ProdutoGravado produto(ResultSet rs, int linha) throws SQLException {
        return new ProdutoGravado(uuid(rs, "id"), rs.getString("nome"), rs.getString("nome_ordem"),
                rs.getString("codigo"), json.mapa(rs.getString("valores")), rs.getBoolean("ativo"),
                OrigemDoProduto.valueOf(rs.getString("origem")), rs.getInt("versao"), rs.getString("miniatura"),
                instante(rs, "atualizado_em"), instante(rs, "excluido_em"));
    }

    /** Indice unico {@code uq_produto_codigo} (sem diferenciar maiusculas, so nao excluidos) → 409. */
    private static <T> T semCodigoRepetido(Supplier<T> gravacao) {
        try {
            return gravacao.get();
        } catch (DuplicateKeyException codigoRepetido) {
            throw new FalhaDoCatalogo(Motivo.CODIGO_EM_USO);
        }
    }
}
