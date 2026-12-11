package com.synapse.crm.atendimento.infrastructure.persistencia;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Objects;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import com.synapse.crm.atendimento.application.respostaavaliacao.ConviteDeAvaliacaoRepositorio;
import com.synapse.crm.core.infrastructure.persistencia.TransacaoObrigatoria;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * Leituras da E245, na conexao da transacao que registra a mensagem (pool do chat).
 *
 * <p>A chave fica em memoria pelo mesmo intervalo das outras de distribuicao
 * ({@code synapse.permissoes.revalidacao}).
 */
@Repository
class ConviteDeAvaliacaoRepositorioJdbc implements ConviteDeAvaliacaoRepositorio {

    static final String CHAVE = "atendimento.resposta_avaliacao_no_finalizado";

    private static final String SQL_HABILITADA =
            "SELECT lower(btrim(valor)) = 'true' FROM configuracao_automacao WHERE chave = ?";

    // Parte da PK de mensagem_origem_automacao (mensagem_id); enviado_em poda a particao de mensagem.
    private static final String SQL_OPCOES =
            """
            SELECT CASE jsonb_typeof(opcao.valor)
                       WHEN 'string' THEN opcao.valor #>> '{}'
                       ELSE opcao.valor ->> 'titulo'
                   END
              FROM mensagem_origem_automacao o
              JOIN mensagem m ON m.id = o.mensagem_id AND m.enviado_em = ?
             CROSS JOIN LATERAL jsonb_array_elements(
                   CASE WHEN jsonb_typeof(m.opcoes) = 'array' THEN m.opcoes ELSE '[]'::jsonb END) AS opcao(valor)
             WHERE o.mensagem_id = ? AND o.tipo = 'AVALIACAO'
            """;

    private final JdbcTemplate chat;
    private final Clock relogio;
    private final Duration validadeDaLeitura;

    private volatile Leitura leitura;

    ConviteDeAvaliacaoRepositorioJdbc(
            @Qualifier(Pools.CHAT_DATA_SOURCE) DataSource chatDataSource,
            Clock relogio,
            @Value("${synapse.permissoes.revalidacao:2s}") Duration validadeDaLeitura) {
        this.chat = new JdbcTemplate(chatDataSource);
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
        TransacaoObrigatoria.exigir("ler a chave de resposta de avaliacao");
        boolean ligada = Boolean.TRUE.equals(chat.query(
                SQL_HABILITADA, linhas -> linhas.next() ? linhas.getBoolean(1) : Boolean.FALSE, CHAVE));
        leitura = new Leitura(ligada, agora);
        return ligada;
    }

    @Override
    public List<String> opcoesDoConvite(UUID mensagemId, Instant enviadoEm) {
        TransacaoObrigatoria.exigir("ler as opcoes do convite de avaliacao");
        return chat.query(
                        SQL_OPCOES,
                        (linha, indice) -> linha.getString(1),
                        Timestamp.from(enviadoEm),
                        mensagemId)
                .stream()
                .filter(Objects::nonNull)
                .toList();
    }

    private record Leitura(boolean ligada, Instant lidaEm) {}
}
