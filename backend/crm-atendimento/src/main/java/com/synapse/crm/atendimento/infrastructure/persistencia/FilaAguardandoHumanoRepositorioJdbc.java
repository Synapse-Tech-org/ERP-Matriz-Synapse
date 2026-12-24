package com.synapse.crm.atendimento.infrastructure.persistencia;

import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import javax.sql.DataSource;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.synapse.crm.atendimento.application.filahumano.FilaAguardandoHumanoRepositorio;
import com.synapse.crm.atendimento.domain.filahumano.MotivoSaidaDaFila;
import com.synapse.crm.core.infrastructure.persistencia.TransacaoObrigatoria;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Adaptador de {@code fila_aguardando_humano} (V139).
 *
 * <p>A chave e lida em memoria pelo mesmo intervalo de {@code ia.distribuicao.atendente_vinculado}
 * ({@code synapse.permissoes.revalidacao}): desligada, o endpoint, o job e as listagens nao tocam a tabela. Se a
 * leitura falhar vale "desligada" ate a proxima, que e o comportamento de antes desta fila existir.
 */
@Repository
class FilaAguardandoHumanoRepositorioJdbc implements FilaAguardandoHumanoRepositorio {

    static final String CHAVE = "ia.distribuicao.fila_aguardando_humano";

    private static final String SQL_HABILITADA =
            "SELECT lower(btrim(valor)) = 'true' FROM configuracao_automacao WHERE chave = ?";

    private static final String SQL_MANTER_POSICAO =
            "UPDATE fila_aguardando_humano SET setor_id = ? WHERE atendimento_id = ? AND saiu_em IS NULL"
                    + " RETURNING entrou_em";

    private static final String SQL_INSERIR =
            "INSERT INTO fila_aguardando_humano (atendimento_id, setor_id, entrou_em) VALUES (?, ?, ?)"
                    + " RETURNING entrou_em";

    private static final String SQL_CANDIDATO =
            """
            SELECT f.id, f.atendimento_id, f.setor_id, f.entrou_em
              FROM fila_aguardando_humano f
             WHERE f.saiu_em IS NULL
               AND f.id <> ALL (?)
               AND (
                    NOT (CASE WHEN f.setor_id IS NULL THEN CAST(? AS boolean) ELSE f.setor_id = ANY (?) END)
                    OR NOT EXISTS (
                        SELECT 1 FROM atendimento a
                         WHERE a.id = f.atendimento_id AND a.status = 'EM_IA' AND a.atendente_id IS NULL)
               )
             ORDER BY f.entrou_em, f.id
             LIMIT 1
            """;

    private static final String SQL_TRAVAR =
            "SELECT id, atendimento_id, setor_id, entrou_em FROM fila_aguardando_humano"
                    + " WHERE id = ? AND saiu_em IS NULL FOR UPDATE SKIP LOCKED";

    private static final String SQL_ENCERRAR =
            "UPDATE fila_aguardando_humano SET saiu_em = ?, motivo_saida = ?, atendente_destino_id = ?"
                    + " WHERE id = ? AND saiu_em IS NULL";

    private static final String SQL_ENCERRAR_ATIVO =
            "UPDATE fila_aguardando_humano SET saiu_em = ?, motivo_saida = ?, atendente_destino_id = ?"
                    + " WHERE atendimento_id = ? AND saiu_em IS NULL";

    private static final String SQL_AGUARDANDO_DESDE =
            """
            SELECT f.atendimento_id, f.entrou_em
              FROM fila_aguardando_humano f
              JOIN atendimento a ON a.id = f.atendimento_id
             WHERE f.saiu_em IS NULL
               AND f.atendimento_id = ANY (?)
               AND a.status = 'EM_IA' AND a.atendente_id IS NULL
            """;

    private static final Logger log = LoggerFactory.getLogger(FilaAguardandoHumanoRepositorioJdbc.class);

    private final JdbcTemplate chat;
    private final JdbcTemplate geral;
    private final Clock relogio;
    private final Duration validadeDaLeitura;

    private volatile Leitura leitura;

    FilaAguardandoHumanoRepositorioJdbc(
            @Qualifier(Pools.CHAT_DATA_SOURCE) DataSource chatDataSource,
            @Qualifier(Pools.GENERAL_DATA_SOURCE) DataSource generalDataSource,
            Clock relogio,
            @Value("${synapse.permissoes.revalidacao:2s}") Duration validadeDaLeitura) {
        this.chat = new JdbcTemplate(chatDataSource);
        this.geral = new JdbcTemplate(generalDataSource);
        this.relogio = relogio;
        this.validadeDaLeitura = validadeDaLeitura;
    }

    @Override
    public boolean habilitada() {
        Instant agora = relogio.instant();
        Leitura atual = leitura;
        if (atual != null && agora.isBefore(atual.lidaEm().plus(validadeDaLeitura))) {
            return atual.ligada();
        }
        boolean ligada;
        try {
            ligada = Boolean.TRUE.equals(geral.query(
                    SQL_HABILITADA, resultados -> resultados.next() ? resultados.getBoolean(1) : Boolean.FALSE, CHAVE));
        } catch (RuntimeException erro) {
            log.warn("Nao foi possivel ler a chave {}: {}. Fila ignorada ate a proxima leitura.", CHAVE, erro.toString());
            ligada = false;
        }
        leitura = new Leitura(ligada, agora);
        return ligada;
    }

    @Override
    public Entrada entrar(UUID atendimentoId, UUID setorId, Instant quando) {
        TransacaoObrigatoria.exigir("entrar na fila aguardando humano");
        Optional<Instant> jaEstava = instantes(SQL_MANTER_POSICAO, setorId, atendimentoId);
        if (jaEstava.isPresent()) {
            return new Entrada(jaEstava.get(), false);
        }
        Instant gravado = instantes(SQL_INSERIR, atendimentoId, setorId, Timestamp.from(quando)).orElseThrow();
        return new Entrada(gravado, true);
    }

    @Override
    public Optional<ItemDaFila> proximoCandidato(
            Set<UUID> itensVistos, Set<UUID> setoresSemDestino, boolean semSetorSemDestino) {
        TransacaoObrigatoria.exigir("proximoCandidato");
        return chat.query(
                        conexao -> {
                            PreparedStatement consulta = conexao.prepareStatement(SQL_CANDIDATO);
                            consulta.setArray(1, uuids(conexao, itensVistos));
                            consulta.setBoolean(2, semSetorSemDestino);
                            consulta.setArray(3, uuids(conexao, setoresSemDestino));
                            return consulta;
                        },
                        (linha, indice) -> item(linha))
                .stream()
                .findFirst();
    }

    @Override
    public Optional<ItemDaFila> travar(UUID itemId) {
        TransacaoObrigatoria.exigir("travar item da fila aguardando humano");
        return chat.query(SQL_TRAVAR, (linha, indice) -> item(linha), itemId).stream().findFirst();
    }

    @Override
    public void encerrar(UUID itemId, MotivoSaidaDaFila motivo, UUID atendenteDestinoId, Instant quando) {
        TransacaoObrigatoria.exigir("encerrar item da fila aguardando humano");
        chat.update(SQL_ENCERRAR, Timestamp.from(quando), motivo.name(), atendenteDestinoId, itemId);
    }

    @Override
    public void encerrarAtivoDoAtendimento(
            UUID atendimentoId, MotivoSaidaDaFila motivo, UUID atendenteDestinoId, Instant quando) {
        TransacaoObrigatoria.exigir("encerrar item ativo da fila aguardando humano");
        chat.update(SQL_ENCERRAR_ATIVO, Timestamp.from(quando), motivo.name(), atendenteDestinoId, atendimentoId);
    }

    private static ItemDaFila item(java.sql.ResultSet linha) throws SQLException {
        return new ItemDaFila(
                linha.getObject("id", UUID.class),
                linha.getObject("atendimento_id", UUID.class),
                linha.getObject("setor_id", UUID.class),
                linha.getTimestamp("entrou_em").toInstant());
    }

    @Override
    public Map<UUID, Instant> aguardandoDesdeNoPoolDoChat(Collection<UUID> atendimentoIds) {
        return aguardandoDesde(chat, atendimentoIds);
    }

    @Override
    public Map<UUID, Instant> aguardandoDesdeNoPoolGeral(Collection<UUID> atendimentoIds) {
        return aguardandoDesde(geral, atendimentoIds);
    }

    private Map<UUID, Instant> aguardandoDesde(JdbcTemplate pool, Collection<UUID> atendimentoIds) {
        if (atendimentoIds.isEmpty()) {
            return Map.of();
        }
        TransacaoObrigatoria.exigir("aguardandoDesde");
        Map<UUID, Instant> espera = new LinkedHashMap<>();
        pool.query(
                conexao -> {
                    PreparedStatement consulta = conexao.prepareStatement(SQL_AGUARDANDO_DESDE);
                    consulta.setArray(1, uuids(conexao, atendimentoIds));
                    return consulta;
                },
                linha -> {
                    espera.put(
                            linha.getObject("atendimento_id", UUID.class),
                            linha.getTimestamp("entrou_em").toInstant());
                });
        return Map.copyOf(espera);
    }

    private Optional<Instant> instantes(String sql, Object... parametros) {
        return chat.query(sql, (linha, indice) -> linha.getTimestamp("entrou_em").toInstant(), parametros)
                .stream()
                .findFirst();
    }

    private static java.sql.Array uuids(Connection conexao, Collection<UUID> ids) throws SQLException {
        return conexao.createArrayOf("uuid", ids.toArray());
    }

    private record Leitura(boolean ligada, Instant lidaEm) {}
}
