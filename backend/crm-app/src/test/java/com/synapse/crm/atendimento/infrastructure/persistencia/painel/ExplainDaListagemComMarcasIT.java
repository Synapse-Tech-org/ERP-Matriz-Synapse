package com.synapse.crm.atendimento.infrastructure.persistencia.painel;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;

import javax.sql.DataSource;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.SynapseCrmApplication;
import com.synapse.crm.atendimento.application.painel.VisaoAtendimento;
import com.synapse.crm.atendimento.application.painel.operacional.FiltroOperacional;
import com.synapse.crm.core.domain.lead.VisibilidadeLead;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * E244: {@code EXPLAIN (ANALYZE, BUFFERS)} das duas listagens do painel (inbox paginada do E225 e fila operacional)
 * sobre uma massa sintetica com marcas pessoais, sob a RLS da aplicacao. O mesmo teste roda no commit anterior as
 * marcas na listagem (antes) e no commit que as acrescenta (depois); o plano sai no log do CI com o prefixo
 * {@code E244_EXPLAIN}. A massa e criada e revertida dentro da transacao: nada fica para os outros testes. Depois das
 * marcas, a inbox tambem explica a consulta a parte dos fixados ({@code _FIXADOS}).
 *
 * <p>Massa: 2.000 leads, 4 ciclos cada (8.000 atendimentos, 2.000 abertos), 6 mensagens por ciclo (48.000), leitura
 * do dono em todos os ciclos e marcas pessoais da Ana e do gestor (nao lida em 1/5 dos abertos, silenciado em 1/7,
 * 3 fixados por usuario).
 */
@SpringBootTest(classes = SynapseCrmApplication.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
class ExplainDaListagemComMarcasIT extends PostgresIT {

    private static final String PREFIXO = "E244-explain-";

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    @Qualifier(Pools.CHAT_DATA_SOURCE) private DataSource chat;

    @Autowired
    @Qualifier(Pools.GENERAL_DATA_SOURCE) private DataSource geral;

    @Test
    void explicaAsListagensComMarcas() {
        UUID ana = idDoUsuario("ana@dev.local");
        UUID bruno = idDoUsuario("bruno@dev.local");
        UUID gestor = idDoUsuario("gestor@dev.local");
        Instant base = LocalDate.now(ZoneOffset.UTC).withDayOfMonth(2).atTime(8, 0).toInstant(ZoneOffset.UTC);

        emTransacaoRevertida(chat, consulta -> {
            semear(consulta, ana, bruno, gestor, base);
            comoAplicacao(consulta, "ATENDENTE", ana);
            inbox(consulta, "INBOX_ATIVOS_ATENDENTE", VisaoAtendimento.ATIVOS, ana, true);
        });
        emTransacaoRevertida(chat, consulta -> {
            semear(consulta, ana, bruno, gestor, base);
            comoAplicacao(consulta, "GESTOR", gestor);
            inbox(consulta, "INBOX_TODOS_GESTOR", VisaoAtendimento.TODOS, gestor, false);
        });
        emTransacaoRevertida(geral, consulta -> {
            semear(consulta, ana, bruno, gestor, base);
            comoAplicacao(consulta, "GESTOR", gestor);
            consulta.execute("SET LOCAL jit = off");
            var filtro = new FiltroOperacional(FiltroOperacional.Fila.EM_ABERTO, null, false, "", null,
                    FiltroOperacional.Sinal.TODOS);
            Instant agora = base.plusSeconds(6 * 3600);
            MapSqlParameterSource parametros = PainelOperacionalRepositorioJdbc.parametrosDaFila(
                    new VisibilidadeLead.Ampla(), gestor, agora, agora.minusSeconds(12 * 3600),
                    agora.plusSeconds(12 * 3600), 15, filtro, null, null, 51);
            String sql = PainelOperacionalRepositorioJdbc.sqlDaFila(filtro, gestor, true);
            var nomeado = new NamedParameterJdbcTemplate(consulta);
            // Primeira pagina: os 3 fixados do gestor antes das 51 normais.
            assertThat(nomeado.queryForList(sql, parametros)).hasSize(54);
            System.out.println("E244_EXPLAIN FILA_OPERACIONAL_EM_ABERTO_GESTOR");
            nomeado.queryForList("EXPLAIN (ANALYZE, BUFFERS) " + sql, parametros, String.class)
                    .forEach(System.out::println);
        });
    }

    private static void inbox(JdbcTemplate consulta, String nome, VisaoAtendimento visao, UUID usuario,
            boolean restrito) {
        // Depois da E244 a inbox le a pagina sem os fixados (EXCLUIR) e os fixados a parte (SOMENTE).
        var escolha = PainelDeAtendimentosRepositorioJdbc.escolherPagina(visao, usuario, restrito, false, null, null,
                51, null, PainelDeAtendimentosRepositorioJdbc.Fixados.EXCLUIR);
        String sql = PainelDeAtendimentosRepositorioJdbc.cartoesDe(escolha.sql());
        Object[] argumentos = escolha.parametros().toArray();
        assertThat(consulta.queryForList(sql, argumentos)).hasSize(51);
        explicar(consulta, nome, sql, argumentos);

        var fixados = PainelDeAtendimentosRepositorioJdbc.escolherPagina(visao, usuario, restrito, false, null, null,
                51, null, PainelDeAtendimentosRepositorioJdbc.Fixados.SOMENTE);
        String sqlFixados = PainelDeAtendimentosRepositorioJdbc.cartoesDe(fixados.sql());
        Object[] argumentosFixados = fixados.parametros().toArray();
        assertThat(consulta.queryForList(sqlFixados, argumentosFixados)).hasSize(3);
        explicar(consulta, nome + "_FIXADOS", sqlFixados, argumentosFixados);
    }

    static void explicar(JdbcTemplate consulta, String nome, String sql, Object[] argumentos) {
        System.out.println("E244_EXPLAIN " + nome);
        consulta.queryForList("EXPLAIN (ANALYZE, BUFFERS) " + sql, String.class, argumentos)
                .forEach(System.out::println);
    }

    private static void emTransacaoRevertida(DataSource fonte, Consumer<JdbcTemplate> trabalho) {
        JdbcTemplate consulta = new JdbcTemplate(fonte);
        new TransactionTemplate(new DataSourceTransactionManager(fonte)).executeWithoutResult(tx -> {
            tx.setRollbackOnly();
            trabalho.accept(consulta);
        });
    }

    private static void comoAplicacao(JdbcTemplate consulta, String papel, UUID usuario) {
        consulta.execute("SET LOCAL ROLE synapse_app");
        consulta.execute("SELECT set_config('app.acesso_clientes', 'true', TRUE)");
        consulta.queryForList("SELECT set_config('app.papel', ?, TRUE)", papel);
        consulta.queryForList("SELECT set_config('app.usuario_id', ?, TRUE)", usuario.toString());
        assertThat(consulta.queryForObject("SELECT row_security_active('atendimento') AND current_user = 'synapse_app'",
                Boolean.class)).isTrue();
    }

    /** Roda como dono (antes do SET ROLE), dentro da transacao que sera revertida. */
    private static void semear(JdbcTemplate jdbc, UUID ana, UUID bruno, UUID gestor, Instant base) {
        jdbc.update("""
                INSERT INTO lead (nome, atendente_responsavel_id, status_basico)
                SELECT ? || n, CASE WHEN n % 4 = 0 THEN ?::uuid ELSE ?::uuid END, 'EM_ATENDIMENTO'::status_basico_lead
                  FROM generate_series(1, 2000) n
                """, PREFIXO, ana, bruno);
        jdbc.update("""
                INSERT INTO atendimento (lead_id, atendente_id, status, iniciado_em, finalizado_em)
                SELECT l.id, l.atendente_responsavel_id,
                       CASE WHEN ciclo = 4 THEN 'EM_ATENDIMENTO' ELSE 'FINALIZADO' END::status_atendimento,
                       ?::timestamptz + ciclo * interval '1 hour' + (random() * interval '50 minutes'),
                       CASE WHEN ciclo = 4 THEN NULL ELSE ?::timestamptz + ciclo * interval '1 hour' + interval '55 minutes' END
                  FROM lead l CROSS JOIN generate_series(1, 4) ciclo
                 WHERE l.nome LIKE ? || '%'
                """, Timestamp.from(base), Timestamp.from(base), PREFIXO);
        jdbc.update("""
                INSERT INTO mensagem (atendimento_id, remetente_tipo, tipo, conteudo, status_entrega, enviado_em)
                SELECT a.id, CASE WHEN n % 2 = 0 THEN 'ATENDENTE' ELSE 'LEAD' END::remetente_tipo,
                       'TEXTO', 'mensagem sintetica', 'ENVIADO', a.iniciado_em + n * interval '1 second'
                  FROM atendimento a JOIN lead l ON l.id = a.lead_id CROSS JOIN generate_series(1, 6) n
                 WHERE l.nome LIKE ? || '%'
                """, PREFIXO);
        jdbc.update("""
                INSERT INTO atendimento_leitura (atendimento_id, usuario_id, lido_ate)
                SELECT a.id, a.atendente_id, a.iniciado_em + interval '3 seconds'
                  FROM atendimento a JOIN lead l ON l.id = a.lead_id WHERE l.nome LIKE ? || '%'
                ON CONFLICT DO NOTHING
                """, PREFIXO);
        for (UUID usuario : List.of(ana, gestor)) {
            jdbc.update("""
                    INSERT INTO atendimento_preferencia_usuario (atendimento_id, usuario_id, marcada_nao_lida, silenciado)
                    SELECT a.id, ?, row_number() OVER (ORDER BY a.id) % 5 = 0, row_number() OVER (ORDER BY a.id) % 7 = 0
                      FROM atendimento a JOIN lead l ON l.id = a.lead_id
                     WHERE l.nome LIKE ? || '%' AND a.status = 'EM_ATENDIMENTO'
                       AND (?::uuid <> ?::uuid OR a.atendente_id = ?::uuid)
                    """, usuario, PREFIXO, usuario, ana, ana);
            jdbc.update("""
                    UPDATE atendimento_preferencia_usuario SET fixado_em = now()
                     WHERE usuario_id = ? AND atendimento_id IN (
                           SELECT p.atendimento_id FROM atendimento_preferencia_usuario p
                             JOIN atendimento a ON a.id = p.atendimento_id JOIN lead l ON l.id = a.lead_id
                            WHERE p.usuario_id = ? AND l.nome LIKE ? || '%' ORDER BY p.atendimento_id LIMIT 3)
                    """, usuario, usuario, PREFIXO);
        }
        jdbc.execute("ANALYZE lead, atendimento, mensagem, atendimento_leitura, atendimento_preferencia_usuario");
    }

    private UUID idDoUsuario(String email) {
        return jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, email);
    }
}
