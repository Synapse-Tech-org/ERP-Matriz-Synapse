package com.synapse.crm.equipe.infrastructure.persistencia;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;

import javax.sql.DataSource;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import com.synapse.crm.equipe.application.disponibilidade.EscopoDoRodizio;

/**
 * O SQL que o rodizio executa, capturado no JDBC. O arquivo {@code rodizio-sql-base.txt} foi gerado a partir do
 * repositorio ANTES das ferias (E242, base {@code db98f14}): com a chave desligada as consultas tem de continuar
 * identicas, byte a byte. Regerar so de proposito, com {@code -Dsynapse.rodizio.gravar-sql=true}.
 */
class AtendenteDisponivelRepositorioSqlTest {

    private static final String ARQUIVO = "rodizio-sql-base.txt";

    @Test
    @DisplayName("chave de ferias desligada: as consultas do rodizio sao identicas as de antes")
    void chaveDesligadaExecutaOMesmoSqlDaBase() throws Exception {
        String atual = capturar("false");

        if (Boolean.getBoolean("synapse.rodizio.gravar-sql")) {
            Files.createDirectories(Path.of("src/test/resources"));
            Files.writeString(Path.of("src/test/resources", ARQUIVO), atual, StandardCharsets.UTF_8);
            return;
        }

        assertThat(atual).isEqualTo(base());
    }

    private static String base() throws IOException {
        try (InputStream entrada =
                AtendenteDisponivelRepositorioSqlTest.class.getClassLoader().getResourceAsStream(ARQUIVO)) {
            assertThat(entrada).as(ARQUIVO).isNotNull();
            return new String(entrada.readAllBytes(), StandardCharsets.UTF_8).replace("\r\n", "\n");
        }
    }

    /** Todas as variantes publicas do rodizio; a leitura de configuracao fica de fora do que se compara. */
    static String capturar(String valorDasChaves) throws SQLException {
        List<String> executado = new ArrayList<>();
        DataSource dataSource = dataSourceQueGrava(executado, valorDasChaves);
        var repositorio = new AtendenteDisponivelRepositorioJdbc(dataSource, dataSource);
        UUID setor = new UUID(0, 1);
        var escopos = List.of(
                EscopoDoRodizio.GLOBAL, new EscopoDoRodizio(null, true), new EscopoDoRodizio(setor, true));

        StringBuilder saida = new StringBuilder();
        for (EscopoDoRodizio escopo : escopos) {
            registrar(saida, "listar " + escopo, executado, () -> repositorio.listarDisponiveisParaIa(escopo));
            registrar(saida, "diagnosticar " + escopo, executado, () -> repositorio.diagnosticar(escopo));
        }
        for (boolean comSetores : new boolean[] {false, true}) {
            registrar(saida, "disponivelPorId comSetores=" + comSetores, executado,
                    () -> repositorio.disponivelPorId(new UUID(0, 2), comSetores));
        }
        return saida.toString();
    }

    private static void registrar(StringBuilder saida, String titulo, List<String> executado, Runnable chamada) {
        executado.clear();
        chamada.run();
        saida.append("=== ").append(titulo).append('\n');
        executado.stream()
                .filter(sql -> !sql.startsWith("SELECT valor FROM configuracao_automacao"))
                .forEach(sql -> saida.append(sql.replace("\r\n", "\n")).append("\n---\n"));
    }

    private static DataSource dataSourceQueGrava(List<String> executado, String valorDasChaves)
            throws SQLException {
        DataSource dataSource = mock(DataSource.class);
        Connection conexao = mock(Connection.class);
        Statement comando = mock(Statement.class);
        when(dataSource.getConnection()).thenReturn(conexao);
        when(conexao.createStatement()).thenReturn(comando);
        when(comando.executeQuery(anyString())).thenAnswer(chamada -> {
            String sql = chamada.getArgument(0);
            executado.add(sql);
            return resultado(sql, valorDasChaves);
        });
        when(conexao.prepareStatement(anyString())).thenAnswer(chamada -> {
            String sql = chamada.getArgument(0);
            PreparedStatement preparado = mock(PreparedStatement.class);
            when(preparado.executeQuery()).thenAnswer(ignorado -> {
                executado.add(sql);
                return resultado(sql, valorDasChaves);
            });
            return preparado;
        });
        return dataSource;
    }

    /** Listas voltam vazias; a chave e o funil devolvem exatamente uma linha. */
    private static ResultSet resultado(String sql, String valorDasChaves) throws SQLException {
        ResultSet linhas = mock(ResultSet.class);
        boolean umaLinha = sql.startsWith("SELECT valor FROM configuracao_automacao") || sql.contains("sem_registro");
        AtomicBoolean lida = new AtomicBoolean();
        when(linhas.next()).thenAnswer(ignorado -> umaLinha && lida.compareAndSet(false, true));
        when(linhas.getString("valor")).thenReturn(valorDasChaves);
        return linhas;
    }
}
