package com.synapse.crm.atendimento.infrastructure.outbox;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.synapse.crm.atendimento.application.reenvio.MensagemParaReenvio;
import com.synapse.crm.atendimento.application.reenvio.ReenvioAutomaticoRepositorio;
import com.synapse.crm.core.infrastructure.persistencia.TransacaoObrigatoria;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Reenvio automatico (E251) em cima da outbox de envio, sem tabela nem coluna novas.
 *
 * <p>A tentativa agendada e uma <b>copia da linha original</b> da outbox (mesmo destino, credencial, conteudo
 * e contexto), com id deterministico derivado da mensagem e {@code proxima_tentativa_em} no futuro. O
 * publicador existente a pega quando vence, em qualquer replica ({@code SKIP LOCKED}), inclusive depois de um
 * restart. O id deterministico + {@code ON CONFLICT DO NOTHING} e o que garante no maximo uma tentativa
 * automatica por mensagem, mesmo com duas execucoes ao mesmo tempo.
 *
 * <p>Custo conhecido: achar a linha original e uma varredura por {@code payload->>'mensagemId'} (nao ha indice
 * de expressao e esta etapa nao cria migration). Acontece so quando chega esta falha especifica.
 */
@Repository
class ReenvioAutomaticoRepositorioJdbc implements ReenvioAutomaticoRepositorio {

    private static final String SQL_BLOQUEAR = """
            SELECT m.id, m.enviado_em, m.atendimento_id, a.lead_id,
                   (m.remetente_tipo = 'ATENDENTE') AS remetente_humano,
                   EXISTS (SELECT 1 FROM outbox_evento o
                            WHERE o.tipo = ? AND o.payload->>'mensagemId' = m.id::text
                              AND o.payload->>'reenvioAutomatico' IS NULL) AS possui_envio_original,
                   (m.status_entrega = 'FALHOU') AS falhou,
                   jsonb_exists(m.erro_entrega, 'reenvioAutomatico') AS reenviada_automaticamente,
                   EXISTS (SELECT 1 FROM mensagem p
                            WHERE p.atendimento_id = m.atendimento_id AND p.remetente_tipo = 'ATENDENTE'
                              AND p.id <> m.id AND p.enviado_em > m.enviado_em
                              AND p.tipo = m.tipo AND p.conteudo IS NOT DISTINCT FROM m.conteudo) AS reenviada_manualmente,
                   (a.status = 'FINALIZADO') AS atendimento_finalizado
              FROM mensagem m
              JOIN atendimento a ON a.id = m.atendimento_id
             WHERE m.id = ?
               FOR UPDATE OF m
            """;

    /** A copia sai sem o aceite da tentativa original e leva a marca que a distingue dela. */
    private static final String SQL_COPIAR_ENVIO = """
            INSERT INTO outbox_evento (id, tipo, payload, criado_em, proxima_tentativa_em)
            SELECT ?, o.tipo, (o.payload - 'aceiteNaFila') || '{"reenvioAutomatico": true}'::jsonb, ?, ?
              FROM outbox_evento o
             WHERE o.tipo = ? AND o.payload->>'mensagemId' = ? AND o.payload->>'reenvioAutomatico' IS NULL
             ORDER BY o.criado_em
             LIMIT 1
            ON CONFLICT (id) DO NOTHING
            """;

    private static final String SQL_REABRIR_MENSAGEM = """
            UPDATE mensagem
               SET status_entrega = 'PENDENTE',
                   erro_entrega = COALESCE(erro_entrega, '{}'::jsonb)
                       || jsonb_build_object('reenvioAutomatico', jsonb_build_object('agendadoEm', ?::text))
             WHERE id = ? AND enviado_em = ? AND status_entrega = 'FALHOU'
            """;

    private final JdbcTemplate chat;

    ReenvioAutomaticoRepositorioJdbc(@Qualifier(Pools.CHAT_DATA_SOURCE) DataSource chatDataSource) {
        this.chat = new JdbcTemplate(chatDataSource);
    }

    @Override
    public Optional<MensagemParaReenvio> bloquearParaReenvio(UUID mensagemId) {
        TransacaoObrigatoria.exigir("bloquear mensagem para reenvio automatico");
        return chat.query(SQL_BLOQUEAR, (rs, i) -> new MensagemParaReenvio(
                        rs.getObject("id", UUID.class),
                        rs.getTimestamp("enviado_em").toInstant(),
                        rs.getObject("atendimento_id", UUID.class),
                        rs.getObject("lead_id", UUID.class),
                        rs.getBoolean("remetente_humano"),
                        rs.getBoolean("possui_envio_original"),
                        rs.getBoolean("falhou"),
                        rs.getBoolean("reenviada_automaticamente"),
                        rs.getBoolean("reenviada_manualmente"),
                        rs.getBoolean("atendimento_finalizado")),
                OutboxRepositorioJdbc.TIPO_ENVIO, mensagemId).stream().findFirst();
    }

    @Override
    public boolean agendar(MensagemParaReenvio mensagem, Instant agora, Duration atraso) {
        TransacaoObrigatoria.exigir("agendar reenvio automatico");
        UUID idDaTentativa = UUID.nameUUIDFromBytes(
                ("reenvio-automatico:" + mensagem.mensagemId()).getBytes(StandardCharsets.UTF_8));
        int copiadas = chat.update(SQL_COPIAR_ENVIO, idDaTentativa, Timestamp.from(agora),
                Timestamp.from(agora.plus(atraso)), OutboxRepositorioJdbc.TIPO_ENVIO, mensagem.mensagemId().toString());
        if (copiadas != 1) return false;
        int reabertas = chat.update(SQL_REABRIR_MENSAGEM, agora.toString(), mensagem.mensagemId(),
                Timestamp.from(mensagem.enviadoEm()));
        if (reabertas != 1) {
            // A linha esta travada e foi lida como falha; nao ter reaberto e invariante quebrada. Desfaz a copia.
            throw new IllegalStateException("reenvio automatico nao reabriu a mensagem " + mensagem.mensagemId());
        }
        return true;
    }
}
