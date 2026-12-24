package com.synapse.crm.atendimento.infrastructure.persistencia.painel;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Arrays;
import java.util.UUID;

import javax.sql.DataSource;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionTemplate;

import com.synapse.crm.app.PostgresIT;
import com.synapse.crm.app.SynapseCrmApplication;
import com.synapse.crm.app.inbox.ApoioVolumeInbox;
import com.synapse.crm.atendimento.application.painel.VisaoAtendimento;
import com.synapse.crm.sharedkernel.persistencia.Pools;

/**
 * E241 (§4.6): mede a listagem do painel com a fila "aguardando atendente" populada, sob a RLS real, no mesmo
 * volume do benchmark do E224 ({@code PainelFase2EquivalenciaIT#medePrimeiraPaginaAtivaComHistoricoERls}) mais 300
 * atendimentos na IA esperando na fila e 5000 itens de historico ja fechados. Opt-in
 * ({@code -Dsynapse.inbox.benchmark=true}); fixture sintetica revertida dentro da transacao, sem dado de cliente.
 *
 * <p>Mede (1) a aba comum "Ativos", cujo SQL nao le a fila, e (2) o filtro novo, so o que le a fila.
 */
@SpringBootTest(classes = SynapseCrmApplication.class, webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("dev")
@EnabledIfSystemProperty(named = "synapse.inbox.benchmark", matches = "true")
class FilaAguardandoHumanoListagemBenchmarkIT extends PostgresIT {

    private static final int PAGINA_DO_PAINEL = 51;
    private static final int RODADAS = 40;

    @Autowired private JdbcTemplate jdbc;

    @Autowired
    @Qualifier(Pools.CHAT_DATA_SOURCE) private DataSource chat;

    @Test
    void medeAListagemComumEOFiltroComAFilaPopulada() {
        UUID ana = idDoUsuario("ana@dev.local");
        UUID bruno = idDoUsuario("bruno@dev.local");
        UUID gestor = idDoUsuario("gestor@dev.local");
        Instant base = LocalDate.now(ZoneOffset.UTC).withDayOfMonth(2).atTime(12, 0).toInstant(ZoneOffset.UTC);
        JdbcTemplate consulta = new JdbcTemplate(chat);

        new TransactionTemplate(new DataSourceTransactionManager(chat)).executeWithoutResult(tx -> {
            tx.setRollbackOnly();
            ApoioVolumeInbox.semear(consulta, ana, bruno, base);
            semearFila(consulta, base);
            assertThat(consulta.queryForObject(
                    "SELECT count(*) FROM fila_aguardando_humano WHERE saiu_em IS NULL", Integer.class)).isEqualTo(300);
            consulta.execute("SET LOCAL ROLE synapse_app");
            consulta.execute("SELECT set_config('app.acesso_clientes', 'true', TRUE)");

            medir(consulta, "ATIVOS_ATENDENTE", "ATENDENTE", ana,
                    PainelDeAtendimentosRepositorioJdbc.escolherPagina(
                            VisaoAtendimento.ATIVOS, ana, true, false, null, null, PAGINA_DO_PAINEL, null), 51);
            medir(consulta, "FILTRO_ATENDENTE", "ATENDENTE", ana,
                    PainelDeAtendimentosRepositorioJdbc.escolherAguardandoHumano(
                            ana, false, null, null, PAGINA_DO_PAINEL), PAGINA_DO_PAINEL);
            medir(consulta, "FILTRO_GESTOR", "GESTOR", gestor,
                    PainelDeAtendimentosRepositorioJdbc.escolherAguardandoHumano(
                            gestor, false, null, null, PAGINA_DO_PAINEL), PAGINA_DO_PAINEL);
        });
    }

    private static void medir(JdbcTemplate consulta, String rotulo, String papel, UUID usuario,
            PainelDeAtendimentosRepositorioJdbc.Escolha escolha, int linhasEsperadas) {
        consulta.execute("SELECT set_config('app.papel', '" + papel + "', TRUE)");
        consulta.queryForList("SELECT set_config('app.usuario_id', ?, TRUE)", usuario.toString());
        String completa = PainelDeAtendimentosRepositorioJdbc.cartoesDe(escolha.sql());
        Object[] argumentos = escolha.parametros().toArray();
        for (int i = 0; i < 5; i++) {
            assertThat(consulta.queryForList(completa, argumentos)).hasSize(linhasEsperadas);
        }
        long[] tempos = new long[RODADAS];
        for (int i = 0; i < tempos.length; i++) {
            long inicio = System.nanoTime();
            consulta.queryForList(completa, argumentos);
            tempos[i] = (System.nanoTime() - inicio) / 1_000;
        }
        Arrays.sort(tempos);
        System.out.printf("FILA_BENCHMARK %s linhas=%d n=%d p50_us=%d p95_us=%d%n",
                rotulo, linhasEsperadas, RODADAS, tempos[RODADAS / 2 - 1], tempos[RODADAS * 19 / 20 - 1]);
        System.out.println("FILA_EXPLAIN " + rotulo);
        consulta.queryForList("EXPLAIN (ANALYZE, BUFFERS) " + completa, String.class, argumentos)
                .forEach(System.out::println);
    }

    private static void semearFila(JdbcTemplate jdbc, Instant base) {
        jdbc.update("""
                INSERT INTO lead (nome, status_basico)
                SELECT 'inbox-benchmark-ia-' || n, 'IA'::status_basico_lead FROM generate_series(1, 300) n
                """);
        jdbc.update("""
                INSERT INTO atendimento (lead_id, status, iniciado_em)
                SELECT l.id, 'EM_IA'::status_atendimento,
                       ?::timestamptz + row_number() OVER (ORDER BY l.nome) * interval '1 minute'
                FROM lead l WHERE l.nome LIKE 'inbox-benchmark-ia-%'
                """, Timestamp.from(base));
        jdbc.update("""
                INSERT INTO mensagem (atendimento_id, remetente_tipo, tipo, conteudo, status_entrega, enviado_em)
                SELECT a.id, 'LEAD'::remetente_tipo, 'TEXTO', 'mensagem sintética', 'ENVIADO',
                       a.iniciado_em + n * interval '1 second'
                FROM atendimento a JOIN lead l ON l.id = a.lead_id CROSS JOIN generate_series(1, 5) n
                WHERE l.nome LIKE 'inbox-benchmark-ia-%'
                """);
        jdbc.update("""
                INSERT INTO fila_aguardando_humano (atendimento_id, entrou_em)
                SELECT a.id, a.iniciado_em
                FROM atendimento a JOIN lead l ON l.id = a.lead_id WHERE l.nome LIKE 'inbox-benchmark-ia-%'
                """);
        jdbc.update("""
                INSERT INTO fila_aguardando_humano (atendimento_id, entrou_em, saiu_em, motivo_saida)
                SELECT a.id, a.iniciado_em, a.iniciado_em + interval '5 minutes', 'DISTRIBUIDO'
                FROM atendimento a JOIN lead l ON l.id = a.lead_id
                WHERE l.nome LIKE 'inbox-benchmark-%' AND l.nome NOT LIKE 'inbox-benchmark-ia-%'
                  AND a.status = 'FINALIZADO'
                ORDER BY a.id LIMIT 5000
                """);
        jdbc.execute("ANALYZE lead, atendimento, mensagem, fila_aguardando_humano");
    }

    private UUID idDoUsuario(String email) {
        return jdbc.queryForObject("SELECT id FROM usuario WHERE email = ?", UUID.class, email);
    }
}
