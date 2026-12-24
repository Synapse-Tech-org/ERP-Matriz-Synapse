package com.synapse.crm.catalogo.infrastructure.persistencia;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import javax.sql.DataSource;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;

import com.synapse.crm.catalogo.application.foto.ImagemDoProduto;
import com.synapse.crm.catalogo.application.foto.ImagensDoProdutoRepositorio;
import com.synapse.crm.catalogo.application.produto.EventoDoProduto;
import com.synapse.crm.catalogo.domain.OrigemDoProduto;
import com.synapse.crm.catalogo.domain.StatusDaImagem;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * {@code produto_imagem} no pool geral (Bulkhead: o catalogo nunca usa o pool do chat). Cada metodo e uma
 * transacao curta; prazos usam o {@code now()} do banco, o mesmo relogio para todas as replicas.
 */
@Repository
@Transactional
class ImagensDoProdutoRepositorioJdbc implements ImagensDoProdutoRepositorio {

    private static final String COLUNAS = "id, produto_id, objeto, status, principal, miniaturas::text AS miniaturas,"
            + " largura, altura, tipo, motivo, tentativas, criado_em";
    private static final String DEPOIS = " * interval '1 second'";
    private static final TypeReference<Map<String, String>> MAPA = new TypeReference<>() {};

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper json;
    private final EventosDoProdutoJdbc eventos;
    private final RowMapper<ImagemDoProduto> linha = this::linha;

    ImagensDoProdutoRepositorioJdbc(@Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource geral, ObjectMapper json,
            EventosDoProdutoJdbc eventos) {
        this.jdbc = new NamedParameterJdbcTemplate(geral);
        this.json = json;
        this.eventos = eventos;
    }

    @Override
    @Transactional(readOnly = true)
    public boolean produtoDisponivel(UUID produtoId) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS (SELECT 1 FROM produto WHERE id = :p AND excluido_em IS NULL)",
                Map.of("p", produtoId), Boolean.class));
    }

    @Override
    @Transactional(readOnly = true)
    public int aguardando(UUID produtoId) {
        Integer total = jdbc.queryForObject("SELECT count(*) FROM produto_imagem WHERE produto_id = :p"
                + " AND status = 'AGUARDANDO'", Map.of("p", produtoId), Integer.class);
        return total == null ? 0 : total;
    }

    @Override
    public void criarAguardando(UUID imagemId, UUID produtoId, String objeto, String tipo, long bytes) {
        jdbc.update("INSERT INTO produto_imagem (id, produto_id, objeto, status, bytes, tipo)"
                + " VALUES (:id, :p, :objeto, 'AGUARDANDO', :bytes, :tipo)",
                Map.of("id", imagemId, "p", produtoId, "objeto", objeto, "bytes", bytes, "tipo", tipo));
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<ImagemDoProduto> buscar(UUID produtoId, UUID imagemId) {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_imagem WHERE id = :id AND produto_id = :p",
                Map.of("id", imagemId, "p", produtoId), linha).stream().findFirst();
    }

    @Override
    public boolean marcarProcessando(UUID imagemId, long bytes) {
        return jdbc.update("UPDATE produto_imagem SET status = 'PROCESSANDO', bytes = :bytes, tentativas = 0,"
                + " lease_ate = NULL, atualizado_em = now() WHERE id = :id AND status = 'AGUARDANDO'",
                Map.of("id", imagemId, "bytes", bytes)) == 1;
    }

    @Override
    public boolean recusar(UUID imagemId, String motivo) {
        return jdbc.update("UPDATE produto_imagem SET status = 'RECUSADA', motivo = :motivo, principal = FALSE,"
                + " lease_ate = NULL, atualizado_em = now()"
                + " WHERE id = :id AND status IN ('AGUARDANDO', 'PROCESSANDO')",
                Map.of("id", imagemId, "motivo", motivo)) == 1;
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<ImagemDoProduto> principal(UUID produtoId) {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_imagem"
                + " WHERE produto_id = :p AND principal AND status = 'PRONTA'",
                Map.of("p", produtoId), linha).stream().findFirst();
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<ImagemDoProduto> ultimaTentativa(UUID produtoId) {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_imagem WHERE produto_id = :p"
                + " AND (status IN ('PROCESSANDO', 'RECUSADA') OR (status = 'PRONTA' AND principal))"
                + " ORDER BY criado_em DESC, id DESC LIMIT 1",
                Map.of("p", produtoId), linha).stream().findFirst();
    }

    @Override
    public int removerTodas(UUID produtoId, UUID atorId) {
        Optional<UUID> anterior = travarProduto(produtoId);
        int marcadas = jdbc.update("UPDATE produto_imagem SET status = 'REMOVENDO', principal = FALSE,"
                + " lease_ate = NULL, atualizado_em = now() WHERE produto_id = :p AND status <> 'REMOVENDO'",
                Map.of("p", produtoId));
        if (anterior.isPresent()) {
            jdbc.update("UPDATE produto SET imagem_principal_id = NULL, atualizado_em = now() WHERE id = :p",
                    Map.of("p", produtoId));
            registrarEvento(produtoId, OrigemDoProduto.MANUAL, atorId, anterior.get(), null);
        }
        return marcadas;
    }

    // ---- job ---------------------------------------------------------------------------------

    @Override
    public List<ImagemDoProduto> reivindicar(int limite, Duration lease, int maximoDeTentativas) {
        return jdbc.query("UPDATE produto_imagem i SET lease_ate = now() + :lease" + DEPOIS + ","
                + " tentativas = i.tentativas + 1, atualizado_em = now()"
                + " WHERE i.id IN (SELECT id FROM produto_imagem WHERE status = 'PROCESSANDO'"
                + "   AND tentativas < :maximo AND (lease_ate IS NULL OR lease_ate < now())"
                + "   ORDER BY atualizado_em, id LIMIT :limite FOR UPDATE SKIP LOCKED)"
                + " RETURNING " + COLUNAS,
                Map.of("lease", lease.toSeconds(), "maximo", maximoDeTentativas, "limite", limite), linha);
    }

    @Override
    public void adiar(UUID imagemId, Duration espera, boolean devolverTentativa) {
        jdbc.update("UPDATE produto_imagem SET lease_ate = now() + :espera" + DEPOIS + ","
                + " tentativas = CASE WHEN :devolver THEN GREATEST(tentativas - 1, 0) ELSE tentativas END"
                + " WHERE id = :id AND status = 'PROCESSANDO'",
                Map.of("id", imagemId, "espera", espera.toSeconds(), "devolver", devolverTentativa));
    }

    @Override
    public Conclusao concluir(UUID imagemId, Map<String, String> miniaturas, int largura, int altura) {
        Optional<UUID> produtoId = jdbc.query("SELECT produto_id FROM produto_imagem WHERE id = :id",
                Map.of("id", imagemId), (rs, i) -> rs.getObject(1, UUID.class)).stream().findFirst();
        if (produtoId.isEmpty()) {
            return Conclusao.DESCARTADA;
        }
        // Ordem fixa de travas (produto, depois imagem), a mesma de removerTodas: sem deadlock entre os dois.
        Optional<UUID> anterior = travarProduto(produtoId.get());
        Optional<ImagemDoProduto> esta = jdbc.query("SELECT " + COLUNAS + " FROM produto_imagem WHERE id = :id"
                + " AND status = 'PROCESSANDO' FOR UPDATE", Map.of("id", imagemId), linha).stream().findFirst();
        if (esta.isEmpty()) {
            return Conclusao.DESCARTADA;
        }
        var parametros = new MapSqlParameterSource("id", imagemId).addValue("p", produtoId.get())
                .addValue("miniaturas", escrever(miniaturas)).addValue("largura", largura).addValue("altura", altura);
        if (principalMaisNova(produtoId.get(), esta.get())) {
            jdbc.update("UPDATE produto_imagem SET status = 'REMOVENDO', miniaturas = CAST(:miniaturas AS jsonb),"
                    + " lease_ate = NULL, atualizado_em = now() WHERE id = :id", parametros);
            return Conclusao.SUPERADA;
        }
        jdbc.update("UPDATE produto_imagem SET status = 'REMOVENDO', principal = FALSE, atualizado_em = now()"
                + " WHERE produto_id = :p AND principal AND status = 'PRONTA' AND id <> :id", parametros);
        jdbc.update("UPDATE produto_imagem SET status = 'PRONTA', principal = TRUE,"
                + " miniaturas = CAST(:miniaturas AS jsonb), largura = :largura, altura = :altura, motivo = NULL,"
                + " lease_ate = NULL, atualizado_em = now() WHERE id = :id", parametros);
        jdbc.update("UPDATE produto SET imagem_principal_id = :id, atualizado_em = now() WHERE id = :p", parametros);
        String origem = jdbc.queryForObject("SELECT origem FROM produto_imagem WHERE id = :id", parametros,
                String.class);
        registrarEvento(produtoId.get(), OrigemDoProduto.valueOf(origem), null, anterior.orElse(null), imagemId);
        return Conclusao.PRINCIPAL;
    }

    @Override
    public List<ImagemDoProduto> recusarEsgotadas(int maximoDeTentativas, String motivo) {
        return jdbc.query("UPDATE produto_imagem SET status = 'RECUSADA', motivo = :motivo, lease_ate = NULL,"
                + " atualizado_em = now() WHERE status = 'PROCESSANDO' AND tentativas >= :maximo"
                + " AND (lease_ate IS NULL OR lease_ate < now()) RETURNING " + COLUNAS,
                Map.of("maximo", maximoDeTentativas, "motivo", motivo), linha);
    }

    @Override
    public int removerFotosDeExcluidos(Duration excluidosHa, int limite) {
        var parametros = Map.of("ha", excluidosHa.toSeconds(), "limite", limite);
        String excluido = " p.excluido_em < now() - :ha" + DEPOIS;
        int imagens = jdbc.update("UPDATE produto_imagem i SET status = 'REMOVENDO', principal = FALSE,"
                + " lease_ate = NULL, atualizado_em = now() WHERE i.id IN (SELECT i2.id FROM produto_imagem i2"
                + "   JOIN produto p ON p.id = i2.produto_id WHERE i2.status <> 'REMOVENDO' AND" + excluido
                + "   LIMIT :limite)", parametros);
        jdbc.update("UPDATE produto p SET imagem_principal_id = NULL, atualizado_em = now()"
                + " WHERE p.imagem_principal_id IS NOT NULL AND" + excluido, parametros);
        return imagens;
    }

    @Override
    public int expirar(Duration aguardandoMaximo, Duration recusadaMantida) {
        return jdbc.update("UPDATE produto_imagem SET status = 'REMOVENDO', principal = FALSE, lease_ate = NULL,"
                + " atualizado_em = now()"
                + " WHERE (status = 'AGUARDANDO' AND criado_em < now() - :aguardando" + DEPOIS + ")"
                + " OR (status = 'RECUSADA' AND atualizado_em < now() - :recusada" + DEPOIS + ")",
                Map.of("aguardando", aguardandoMaximo.toSeconds(), "recusada", recusadaMantida.toSeconds()));
    }

    @Override
    @Transactional(readOnly = true)
    public List<ImagemDoProduto> paraRemover(int limite) {
        return jdbc.query("SELECT " + COLUNAS + " FROM produto_imagem WHERE status = 'REMOVENDO'"
                + " ORDER BY atualizado_em, id LIMIT :limite", Map.of("limite", limite), linha);
    }

    @Override
    public void apagar(UUID imagemId) {
        jdbc.update("DELETE FROM produto_imagem WHERE id = :id AND status = 'REMOVENDO'", Map.of("id", imagemId));
    }

    // ---- apoio -------------------------------------------------------------------------------

    /** Trava o produto e devolve a principal atual dele. */
    private Optional<UUID> travarProduto(UUID produtoId) {
        return jdbc.query("SELECT imagem_principal_id FROM produto WHERE id = :p FOR UPDATE",
                Map.of("p", produtoId), (rs, i) -> rs.getObject(1, UUID.class)).stream()
                .filter(java.util.Objects::nonNull).findFirst();
    }

    private boolean principalMaisNova(UUID produtoId, ImagemDoProduto esta) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM produto_imagem"
                + " WHERE produto_id = :p AND principal AND status = 'PRONTA' AND id <> :id AND criado_em > :criado)",
                new MapSqlParameterSource("p", produtoId).addValue("id", esta.id())
                        .addValue("criado", java.sql.Timestamp.from(esta.criadoEm())),
                Boolean.class));
    }

    /** Pelo mesmo caminho dos demais eventos do produto ({@link EventosDoProdutoJdbc}). */
    private void registrarEvento(UUID produtoId, OrigemDoProduto origem, UUID atorId, UUID anterior, UUID nova) {
        eventos.registrar(List.of(EventoDoProduto.daFoto(produtoId, origem, atorId, anterior, nova)));
    }

    private String escrever(Object valor) {
        try {
            return json.writeValueAsString(valor);
        } catch (JsonProcessingException erro) {
            throw new IllegalStateException("falha ao serializar dados da foto", erro);
        }
    }

    private ImagemDoProduto linha(ResultSet rs, int indice) throws SQLException {
        return new ImagemDoProduto(
                rs.getObject("id", UUID.class),
                rs.getObject("produto_id", UUID.class),
                rs.getString("objeto"),
                StatusDaImagem.valueOf(rs.getString("status")),
                rs.getBoolean("principal"),
                ler(rs.getString("miniaturas")),
                (Integer) rs.getObject("largura"),
                (Integer) rs.getObject("altura"),
                rs.getString("tipo"),
                rs.getString("motivo"),
                rs.getInt("tentativas"),
                rs.getTimestamp("criado_em").toInstant());
    }

    private Map<String, String> ler(String texto) {
        try {
            return texto == null ? Map.of() : json.readValue(texto, MAPA);
        } catch (JsonProcessingException erro) {
            throw new IllegalStateException("miniaturas ilegiveis em produto_imagem", erro);
        }
    }
}
