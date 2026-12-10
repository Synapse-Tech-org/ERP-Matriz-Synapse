package com.synapse.crm.atendimento.infrastructure.persistencia.painel;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.synapse.crm.atendimento.application.preferencia.PreferenciaDoAtendimentoRepositorio;
import com.synapse.crm.core.infrastructure.persistencia.TransacaoObrigatoria;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Marcas pessoais do card (E244) no pool do chat, como a {@code atendimento_leitura}. Nenhum {@code WHERE} aqui
 * recorta por visibilidade: quem recorta e a RLS de {@code atendimento} (nos {@code JOIN}) e a de
 * {@code atendimento_preferencia_usuario} (so as proprias linhas; escrita so em atendimento alcancavel).
 *
 * <p>Mora no pacote do painel porque a definicao de "fixado que vale" ({@link #FIXADOS_VIGENTES}) e uma so para o
 * limite e para as duas listagens.
 */
@Repository
class PreferenciaDoAtendimentoRepositorioJdbc implements PreferenciaDoAtendimentoRepositorio {

    /**
     * Leads fixados pelo usuario corrente, com o instante da fixacao. Vale so a marca do ciclo mais novo do lead: um
     * atendimento novo do mesmo cliente comeca sem marca, e o fixado antigo deixa de contar no limite (senao ocuparia
     * uma vaga que o usuario nao enxerga para desfazer). O {@code JOIN atendimento} aplica a RLS: fixado de atendimento
     * que saiu da visao do usuario (transferido, por exemplo) tambem nao conta nem aparece.
     */
    static final String FIXADOS_VIGENTES =
            """
            SELECT alvo.lead_id, preferencia.fixado_em
              FROM atendimento_preferencia_usuario preferencia
              JOIN atendimento alvo ON alvo.id = preferencia.atendimento_id
             WHERE preferencia.usuario_id = app_usuario_id()
               AND preferencia.fixado_em IS NOT NULL
               AND NOT EXISTS (
                     SELECT 1 FROM atendimento mais_novo
                      WHERE mais_novo.lead_id = alvo.lead_id
                        AND (mais_novo.iniciado_em, mais_novo.id) > (alvo.iniciado_em, alvo.id))
            """;

    private static final String SQL_DEFINIR_NAO_LIDA =
            """
            INSERT INTO atendimento_preferencia_usuario (atendimento_id, usuario_id, marcada_nao_lida, atualizado_em)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (atendimento_id, usuario_id) DO UPDATE
                    SET marcada_nao_lida = EXCLUDED.marcada_nao_lida, atualizado_em = EXCLUDED.atualizado_em
            """;

    private static final String SQL_DEFINIR_SILENCIADO =
            """
            INSERT INTO atendimento_preferencia_usuario (atendimento_id, usuario_id, silenciado, atualizado_em)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (atendimento_id, usuario_id) DO UPDATE
                    SET silenciado = EXCLUDED.silenciado, atualizado_em = EXCLUDED.atualizado_em
            """;

    /** Serializa as fixacoes do mesmo usuario: duas abas no limite nao podem passar juntas da conta. */
    private static final String SQL_TRAVAR_FIXACOES_DO_USUARIO =
            "SELECT pg_advisory_xact_lock(hashtextextended('atendimento_preferencia.fixado:' || ?::text, 0))";

    private static final String SQL_JA_FIXADO =
            """
            SELECT EXISTS (SELECT 1 FROM atendimento_preferencia_usuario
                            WHERE atendimento_id = ? AND usuario_id = ? AND fixado_em IS NOT NULL)
            """;

    private static final String SQL_CONTAR_FIXADOS = "SELECT count(*) FROM (" + FIXADOS_VIGENTES + ") fixados";

    private static final String SQL_FIXAR =
            """
            INSERT INTO atendimento_preferencia_usuario (atendimento_id, usuario_id, fixado_em, atualizado_em)
            VALUES (?, ?, ?, ?)
            ON CONFLICT (atendimento_id, usuario_id) DO UPDATE
                    SET fixado_em = EXCLUDED.fixado_em, atualizado_em = EXCLUDED.atualizado_em
            """;

    private static final String SQL_DESAFIXAR =
            """
            UPDATE atendimento_preferencia_usuario SET fixado_em = NULL, atualizado_em = ?
             WHERE atendimento_id = ? AND usuario_id = ? AND fixado_em IS NOT NULL
            """;

    private static final String SQL_SILENCIADOS =
            """
            SELECT preferencia.atendimento_id
              FROM atendimento_preferencia_usuario preferencia
              JOIN atendimento a ON a.id = preferencia.atendimento_id
             WHERE preferencia.usuario_id = ? AND preferencia.silenciado AND a.status <> 'FINALIZADO'
            """;

    private final JdbcTemplate chat;

    PreferenciaDoAtendimentoRepositorioJdbc(@Qualifier(Pools.CHAT_DATA_SOURCE) DataSource chatDataSource) {
        this.chat = new JdbcTemplate(chatDataSource);
    }

    @Override
    public void definirNaoLida(UUID atendimentoId, UUID usuarioId, boolean marcada, Instant quando) {
        TransacaoObrigatoria.exigir("definirNaoLida");
        chat.update(SQL_DEFINIR_NAO_LIDA, atendimentoId, usuarioId, marcada, Timestamp.from(quando));
    }

    @Override
    public void definirSilenciado(UUID atendimentoId, UUID usuarioId, boolean silenciado, Instant quando) {
        TransacaoObrigatoria.exigir("definirSilenciado");
        chat.update(SQL_DEFINIR_SILENCIADO, atendimentoId, usuarioId, silenciado, Timestamp.from(quando));
    }

    @Override
    public boolean fixar(UUID atendimentoId, UUID usuarioId, Instant quando, int limite) {
        TransacaoObrigatoria.exigir("fixar");
        chat.queryForObject(SQL_TRAVAR_FIXACOES_DO_USUARIO, Object.class, usuarioId);
        if (Boolean.TRUE.equals(chat.queryForObject(SQL_JA_FIXADO, Boolean.class, atendimentoId, usuarioId))) {
            return true;
        }
        Long fixados = chat.queryForObject(SQL_CONTAR_FIXADOS, Long.class);
        if (fixados != null && fixados >= limite) {
            return false;
        }
        chat.update(SQL_FIXAR, atendimentoId, usuarioId, Timestamp.from(quando), Timestamp.from(quando));
        return true;
    }

    @Override
    public void desafixar(UUID atendimentoId, UUID usuarioId, Instant quando) {
        TransacaoObrigatoria.exigir("desafixar");
        chat.update(SQL_DESAFIXAR, Timestamp.from(quando), atendimentoId, usuarioId);
    }

    @Override
    public List<UUID> silenciados(UUID usuarioId) {
        TransacaoObrigatoria.exigir("silenciados");
        return chat.queryForList(SQL_SILENCIADOS, UUID.class, usuarioId);
    }
}
