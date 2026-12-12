package com.synapse.crm.atendimento.infrastructure.persistencia;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.UUID;

import javax.sql.DataSource;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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
    static final String CHAVE_JANELA = "atendimento.resposta_avaliacao_janela_minutos";

    private static final Logger LOG = LoggerFactory.getLogger(ConviteDeAvaliacaoRepositorioJdbc.class);

    private static final String SQL_CHAVES = "SELECT chave, valor FROM configuracao_automacao WHERE chave IN (?, ?)";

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
        return lerChaves().ligada();
    }

    @Override
    public Optional<Duration> janela() {
        return lerChaves().janela();
    }

    private Leitura lerChaves() {
        Instant agora = relogio.instant();
        Leitura atual = leitura;
        // Relogio que voltou (ajuste de horario) tambem invalida o que esta em memoria.
        if (atual != null
                && !agora.isBefore(atual.lidaEm())
                && agora.isBefore(atual.lidaEm().plus(validadeDaLeitura))) {
            return atual;
        }
        TransacaoObrigatoria.exigir("ler as chaves de resposta de avaliacao");
        Map<String, String> valores = new HashMap<>();
        chat.query(
                SQL_CHAVES,
                linha -> {
                    valores.put(linha.getString(1), linha.getString(2));
                },
                CHAVE,
                CHAVE_JANELA);
        Leitura nova = new Leitura(
                "true".equalsIgnoreCase(valores.getOrDefault(CHAVE, "").strip()),
                minutos(valores.get(CHAVE_JANELA)),
                agora);
        leitura = nova;
        return nova;
    }

    private static Optional<Duration> minutos(String valor) {
        if (valor != null && valor.strip().matches("[1-9]\\d{0,6}")) {
            return Optional.of(Duration.ofMinutes(Long.parseLong(valor.strip())));
        }
        LOG.warn("Valor invalido em {}: a resposta de avaliacao nao sera reconhecida.", CHAVE_JANELA);
        return Optional.empty();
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

    private record Leitura(boolean ligada, Optional<Duration> janela, Instant lidaEm) {}
}
