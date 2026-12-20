package com.synapse.crm.catalogo.infrastructure.persistencia;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.synapse.crm.catalogo.application.exportacao.Exportacao;
import com.synapse.crm.catalogo.application.exportacao.ExportacoesRepositorio;
import com.synapse.crm.catalogo.application.exportacao.FiltroDaExportacao;
import com.synapse.crm.catalogo.application.exportacao.ProdutoExportado;
import com.synapse.crm.catalogo.domain.ColunaDoProduto;
import com.synapse.crm.catalogo.domain.TextoDeBusca;
import com.synapse.crm.catalogo.domain.planilha.FormatoDePlanilha;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * {@code produto_exportacao} e a leitura paginada de produtos da exportacao, no pool geral. O filtro vira SQL
 * aqui, so com parametros: termos de busca (ja reduzidos a letras e digitos) em {@code busca LIKE}, colunas em
 * {@code valores @> jsonb} (GIN {@code jsonb_path_ops}), keyset em {@code (nome_ordem, id)}.
 */
@Repository
@Transactional
class ExportacoesRepositorioJdbc implements ExportacoesRepositorio {

    private static final String COLUNAS = "id, formato, status, filtro::text AS filtro, objeto, total, processadas,"
            + " erro, criado_por, criado_em, concluida_em";

    private static final String SQL_REIVINDICAR = "UPDATE produto_exportacao SET status = 'PROCESSANDO', lease_ate = :ate"
            + " WHERE id = (SELECT id FROM produto_exportacao WHERE status IN ('PENDENTE', 'PROCESSANDO')"
            + " AND (lease_ate IS NULL OR lease_ate < :agora) ORDER BY criado_em, id LIMIT 1 FOR UPDATE SKIP LOCKED)"
            + " RETURNING " + COLUNAS;

    private final NamedParameterJdbcTemplate jdbc;
    private final JsonDoCatalogo json;

    ExportacoesRepositorioJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral, ObjectMapper mapper) {
        this.jdbc = new NamedParameterJdbcTemplate(new JdbcTemplate(geral));
        this.json = new JsonDoCatalogo(mapper);
    }

    @Override
    public void criar(UUID id, FormatoDePlanilha formato, FiltroDaExportacao filtro, UUID criadoPor) {
        jdbc.update("INSERT INTO produto_exportacao (id, formato, status, filtro, criado_por)"
                + " VALUES (:id, :formato, 'PENDENTE', CAST(:filtro AS jsonb), :criadoPor)",
                new MapSqlParameterSource("id", id).addValue("formato", formato.name())
                        .addValue("filtro", json.escrever(gravavel(filtro))).addValue("criadoPor", criadoPor));
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<Exportacao> buscar(UUID id) {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_exportacao WHERE id = :id",
                new MapSqlParameterSource("id", id), this::exportacao).stream().findFirst();
    }

    @Override
    public Optional<Exportacao> reivindicar(Instant agora, Instant leaseAte) {
        return jdbc.query(SQL_REIVINDICAR, new MapSqlParameterSource("agora", Timestamp.from(agora))
                .addValue("ate", Timestamp.from(leaseAte)), this::exportacao).stream().findFirst();
    }

    @Override
    public void registrarTotal(UUID id, int total) {
        jdbc.update("UPDATE produto_exportacao SET total = :total, processadas = 0 WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("total", total));
    }

    @Override
    public void registrarProgresso(UUID id, int processadas, Instant leaseAte) {
        jdbc.update("UPDATE produto_exportacao SET processadas = :processadas, lease_ate = :ate WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("processadas", processadas)
                        .addValue("ate", Timestamp.from(leaseAte)));
    }

    @Override
    public void concluir(UUID id, String objeto, Instant agora) {
        jdbc.update("UPDATE produto_exportacao SET status = 'CONCLUIDA', objeto = :objeto, concluida_em = :agora,"
                + " lease_ate = NULL WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("objeto", objeto).addValue("agora", Timestamp.from(agora)));
    }

    @Override
    public void falhar(UUID id, String erro, Instant agora) {
        jdbc.update("UPDATE produto_exportacao SET status = 'FALHOU', erro = :erro, concluida_em = :agora,"
                + " lease_ate = NULL WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("erro", erro).addValue("agora", Timestamp.from(agora)));
    }

    @Override
    public void adiar(UUID id, Instant ate) {
        jdbc.update("UPDATE produto_exportacao SET lease_ate = :ate WHERE id = :id",
                new MapSqlParameterSource("id", id).addValue("ate", Timestamp.from(ate)));
    }

    @Override
    @Transactional(readOnly = true)
    public List<Exportacao> expiradas(Instant limite, int maximo) {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_exportacao WHERE status = 'CONCLUIDA'"
                + " AND objeto IS NOT NULL AND concluida_em < :limite ORDER BY concluida_em LIMIT :maximo",
                new MapSqlParameterSource("limite", Timestamp.from(limite)).addValue("maximo", maximo),
                this::exportacao);
    }

    @Override
    public void esquecerArquivo(UUID id) {
        jdbc.update("UPDATE produto_exportacao SET objeto = NULL WHERE id = :id", new MapSqlParameterSource("id", id));
    }

    @Override
    @Transactional(readOnly = true)
    public List<ColunaDoProduto> colunas() {
        return ColunasDoCatalogoJdbc.todas(jdbc, json);
    }

    @Override
    @Transactional(readOnly = true)
    public int contar(FiltroDaExportacao filtro) {
        MapSqlParameterSource p = new MapSqlParameterSource();
        Integer total = jdbc.queryForObject("SELECT count(*) FROM produto WHERE " + onde(filtro, p), p, Integer.class);
        return total == null ? 0 : total;
    }

    @Override
    @Transactional(readOnly = true)
    public List<ProdutoExportado> pagina(FiltroDaExportacao filtro, Optional<ProdutoExportado> apos, int limite) {
        MapSqlParameterSource p = new MapSqlParameterSource("limite", limite);
        StringBuilder sql = new StringBuilder("SELECT id, nome_ordem, nome, codigo, valores::text AS valores, ativo"
                + " FROM produto WHERE ").append(onde(filtro, p));
        apos.ifPresent(ultimo -> {
            sql.append(" AND (nome_ordem, id) > (:ordemApos, :idApos)");
            p.addValue("ordemApos", ultimo.nomeOrdem()).addValue("idApos", ultimo.id());
        });
        sql.append(" ORDER BY nome_ordem, id LIMIT :limite");
        return jdbc.query(sql.toString(), p, (rs, n) -> new ProdutoExportado(
                rs.getObject("id", UUID.class), rs.getString("nome_ordem"), rs.getString("nome"),
                rs.getString("codigo"), json.mapa(rs.getString("valores")), rs.getBoolean("ativo")));
    }

    /** So parametros; nenhum texto do usuario entra no SQL (a chave de coluna ja passou pelo padrao seguro). */
    private String onde(FiltroDaExportacao filtro, MapSqlParameterSource p) {
        List<String> condicoes = new ArrayList<>(List.of("excluido_em IS NULL"));
        for (int i = 0; i < filtro.termos().size(); i++) {
            condicoes.add("busca LIKE :termo" + i);
            p.addValue("termo" + i, "%" + filtro.termos().get(i) + "%");
        }
        if (filtro.ativo() != null) {
            condicoes.add("ativo = :ativo");
            p.addValue("ativo", filtro.ativo());
        }
        if (FiltroDaExportacao.COM_FOTO.equals(filtro.foto())) {
            condicoes.add("imagem_principal_id IS NOT NULL");
        } else if (FiltroDaExportacao.SEM_FOTO.equals(filtro.foto())) {
            condicoes.add("imagem_principal_id IS NULL");
        }
        int i = 0;
        for (Map.Entry<String, Object> coluna : filtro.colunas().entrySet()) {
            condicoes.add("valores @> CAST(:coluna" + i + " AS jsonb)");
            p.addValue("coluna" + i, json.escrever(Map.of(coluna.getKey(), coluna.getValue())));
            i++;
        }
        return String.join(" AND ", condicoes);
    }

    private static Map<String, Object> gravavel(FiltroDaExportacao filtro) {
        Map<String, Object> gravado = new LinkedHashMap<>();
        gravado.put("q", filtro.q());
        gravado.put("ativo", filtro.ativo());
        gravado.put("foto", filtro.foto());
        gravado.put("f", filtro.colunas());
        return gravado;
    }

    @SuppressWarnings("unchecked")
    private FiltroDaExportacao filtro(String texto) {
        Map<String, Object> gravado = json.mapa(texto);
        String q = (String) gravado.get("q");
        Object f = gravado.get("f");
        return new FiltroDaExportacao(q, q == null ? List.of() : TextoDeBusca.termos(q), (Boolean) gravado.get("ativo"),
                (String) gravado.get("foto"), f instanceof Map<?, ?> m ? (Map<String, Object>) m : Map.of());
    }

    private Exportacao exportacao(ResultSet rs, int n) throws SQLException {
        return new Exportacao(
                rs.getObject("id", UUID.class),
                FormatoDePlanilha.valueOf(rs.getString("formato")),
                rs.getString("status"),
                filtro(rs.getString("filtro")),
                rs.getString("objeto"),
                (Integer) rs.getObject("total"),
                rs.getInt("processadas"),
                rs.getString("erro"),
                rs.getObject("criado_por", UUID.class),
                ImportacoesRepositorioJdbc.instante(rs, "criado_em"),
                ImportacoesRepositorioJdbc.instante(rs, "concluida_em"));
    }
}
