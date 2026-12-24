package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Statement;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.StringJoiner;
import java.util.UUID;
import java.util.function.Supplier;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.ConnectionCallback;

import com.synapse.crm.catalogo.application.produto.CursorDaLista;
import com.synapse.crm.catalogo.application.produto.OrdemDaLista;

/**
 * Volume da E258 (desenho, secao 9): 100 mil produtos com 50 colunas ativas, gerados por {@code generate_series}
 * so neste teste. Mede as rotas de ponta a ponta (HTTP + JSON + banco), registra o {@code EXPLAIN (ANALYZE,
 * BUFFERS)} das consultas equivalentes em {@code docs/automacao/e258-medicoes.md} e afirma as metas: lista e
 * busca da tela abaixo de 300 ms, busca da IA abaixo de 150 ms (mediana; folga de CI no fator abaixo).
 */
class MassaDeProdutosIT extends CatalogoDeProdutosITBase {

    private static final int PRODUTOS_NA_MASSA = 100_000;
    private static final int AQUECIMENTO = 2;
    private static final int REPETICOES = 7;
    /** Docker em CI compartilhado oscila; a meta vale para a mediana, com esta folga multiplicativa. */
    private static final double FOLGA_DE_CI = 1.5;
    private static final long META_LISTA_MS = 300;
    private static final long META_IA_MS = 150;
    private static final long TETO_SINCRONIZACAO_MS = 1_000;
    private static final Path ARQUIVO_DE_MEDICOES = Path.of("..", "..", "docs", "automacao", "e258-medicoes.md");

    private static final String PERGUNTA_DA_IA = "voce tem furadeira de impacto sem fio?";
    private static final String SELECT_DA_LISTA = """
            SELECT p.id, p.nome, p.nome_ordem, p.codigo, p.valores::text AS valores, p.ativo, p.origem, p.versao,
                   p.atualizado_em, p.excluido_em, i.miniaturas->>'p' AS miniatura
              FROM produto p LEFT JOIN produto_imagem i ON i.id = p.imagem_principal_id AND i.status = 'PRONTA'
             WHERE p.excluido_em IS NULL""";

    private final List<Medicao> medicoes = new ArrayList<>();
    private final Map<String, String> planos = new LinkedHashMap<>();

    record Medicao(String cenario, long mediana, long maximo, long meta) {}

    @Test
    @DisplayName("100 mil produtos x 50 colunas: lista, busca, IA, contagem e sincronizacao dentro das metas")
    void massa() throws IOException {
        long inicioDaCarga = System.nanoTime();
        gerarMassa();
        long cargaEmSegundos = (System.nanoTime() - inicioDaCarga) / 1_000_000_000L;
        String meio = cursorNoMeio();

        medir("1a pagina por nome (50)", META_LISTA_MS, () -> chamar(HttpMethod.GET, PRODUTOS + "?limite=50", null, admin()));
        medir("pagina no meio (cursor em 50 mil)", META_LISTA_MS,
                () -> chamar(HttpMethod.GET, PRODUTOS + "?limite=50&cursor=" + meio, null, admin()));
        medir("busca da tela, 1 termo (furadeira)", META_LISTA_MS,
                () -> chamar(HttpMethod.GET, PRODUTOS + "?limite=50&q=furadeira", null, admin()));
        medir("busca da tela, 2 termos (furadeira impacto)", META_LISTA_MS,
                () -> chamar(HttpMethod.GET, PRODUTOS + "?limite=50&q=furadeira impacto", null, admin()));
        medir("busca da IA, pergunta natural", META_IA_MS,
                () -> interno(INTERNO + "/busca?limite=10&q=" + PERGUNTA_DA_IA, null));
        medirContagemSemCache();
        medir("sincronizacao, retrato de 500", TETO_SINCRONIZACAO_MS, () -> interno(INTERNO + "/ativos?limite=500", null));

        registrarPlanos(meio);
        gravar(cargaEmSegundos);

        for (Medicao medicao : medicoes) {
            assertThat((double) medicao.mediana()).as(medicao.cenario())
                    .isLessThan(medicao.meta() * FOLGA_DE_CI);
        }
    }

    private void gerarMassa() {
        List<String> colunasExtras = criarColunasExtras();
        StringJoiner pares = new StringJoiner(",\n");
        List<String> blocos = new ArrayList<>();
        int noBloco = 0;
        for (String chave : colunasExtras) {
            pares.add("'" + chave + "', " + valorGerado(chave));
            if (++noBloco == 15) {
                blocos.add("jsonb_build_object(" + pares + ")");
                pares = new StringJoiner(",\n");
                noBloco = 0;
            }
        }
        if (noBloco > 0) {
            blocos.add("jsonb_build_object(" + pares + ")");
        }
        String carga = """
                INSERT INTO produto (nome, nome_ordem, codigo, valores, busca, ativo)
                SELECT nome, lower(nome), codigo, valores,
                       lower(nome) || ' | ' || lower(codigo) || ' | ' || lower(valores->>'descricao')
                         || ' | ' || (valores->>'texto_01') || ' | ' || (valores->>'texto_02'),
                       g % 10 <> 0
                  FROM (SELECT g, cat || ' ' || adj || ' ' || marca || ' ' || g AS nome,
                               'SKU-' || lpad(g::text, 6, '0') AS codigo,
                               jsonb_build_object('preco', round((g % 5000)::numeric + 0.9, 2), 'estoque', g % 300,
                                   'descricao', 'Ferramenta ' || lower(cat) || ' ' || lower(adj) || ' da linha ' || marca)
                               || """ + String.join(" || ", blocos) + """
                                AS valores
                          FROM (SELECT g,
                                  (ARRAY['Furadeira','Parafusadeira','Serra','Martelo','Chave','Alicate','Broca',
                                         'Lixadeira','Esmerilhadeira','Trena','Nivel','Esquadro','Serrote','Formao',
                                         'Plaina','Torno','Morsa','Grampo','Pistola','Compressor'])[1 + g % 20] AS cat,
                                  (ARRAY['Profissional','Compacta','de Impacto','Sem Fio','Industrial','Eletrica',
                                         'Manual','Reforcada','Portatil','Premium'])[1 + (g / 20) % 10] AS adj,
                                  (ARRAY['Bosch','Makita','Dewalt','Stanley','Tramontina','Vonder','Black Decker',
                                         'Skil','Einhell','Worker'])[1 + (g / 200) % 10] AS marca
                                  FROM generate_series(1,""" + PRODUTOS_NA_MASSA + ") g) base) gerado";
        carregarComIndicesEmLote(carga);
        jdbc.execute("VACUUM ANALYZE produto");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto_coluna WHERE ativa", Integer.class)).isEqualTo(50);
    }

    /**
     * Uma conexao so, com lista pendente do GIN e memoria de manutencao maiores nesta sessao: os dois GIN da V150
     * (trigram e jsonb) recebem centenas de entradas por linha. Nada muda no esquema compartilhado.
     */
    private void carregarComIndicesEmLote(String carga) {
        jdbc.execute((ConnectionCallback<Void>) conexao -> {
            try (Statement comando = conexao.createStatement()) {
                comando.execute("SET maintenance_work_mem = '256MB'");
                comando.execute("SET gin_pending_list_limit = '64MB'");
                try {
                    comando.execute(carga);
                } finally {
                    comando.execute("RESET gin_pending_list_limit");
                    comando.execute("RESET maintenance_work_mem");
                }
            }
            return null;
        });
    }

    /** 45 colunas alem das 5 padrao: 15 texto (3 pesquisaveis), 10 numero, 5 moeda, 5 sim/nao, 5 lista, 5 url. */
    private List<String> criarColunasExtras() {
        List<String> chaves = new ArrayList<>();
        int ordem = 100;
        for (int i = 1; i <= 45; i++) {
            String tipo = i <= 15 ? "TEXTO" : i <= 25 ? "NUMERO" : i <= 30 ? "MOEDA" : i <= 35 ? "SIM_NAO"
                    : i <= 40 ? "LISTA" : "URL";
            String chave = tipo.toLowerCase().replace("_", "") + "_" + String.format("%02d", i);
            if (tipo.equals("TEXTO")) {
                chave = "texto_" + String.format("%02d", i);
            }
            jdbc.update("""
                    INSERT INTO produto_coluna (chave, rotulo, tipo, opcoes, ordem, pesquisavel)
                    VALUES (?, ?, ?, CAST(? AS jsonb), ?, ?)""", chave, "Coluna " + i, tipo,
                    tipo.equals("LISTA") ? "[\"Azul\",\"Verde\",\"Preto\",\"Branco\"]" : null, ordem += 10,
                    tipo.equals("TEXTO") && i <= 3);
            chaves.add(chave);
        }
        jdbc.update("UPDATE catalogo_estado SET versao_busca = 1");
        return chaves;
    }

    private static String valorGerado(String chave) {
        int i = Integer.parseInt(chave.substring(chave.length() - 2));
        if (chave.startsWith("texto")) {
            return "'valor ' || (g % 97) || ' coluna " + i + "'";
        }
        if (chave.startsWith("numero")) {
            return "g % " + (i * 10);
        }
        if (chave.startsWith("moeda")) {
            return "round((g % 1000)::numeric + 0.5, 2)";
        }
        if (chave.startsWith("simnao")) {
            return "(g + " + i + ") % 2 = 0";
        }
        if (chave.startsWith("lista")) {
            return "(ARRAY['Azul','Verde','Preto','Branco'])[1 + (g + " + i + ") % 4]";
        }
        return "'https://loja.test/p/' || g";
    }

    private String cursorNoMeio() {
        Map<String, Object> linha = jdbc.queryForMap(
                "SELECT id, nome_ordem FROM produto WHERE excluido_em IS NULL ORDER BY nome_ordem, id OFFSET ? LIMIT 1",
                PRODUTOS_NA_MASSA / 2);
        return new CursorDaLista(OrdemDaLista.NOME, (UUID) linha.get("id"), (String) linha.get("nome_ordem")).codificar();
    }

    private void medir(String cenario, long meta, Supplier<ResponseEntity<String>> chamada) {
        for (int i = 0; i < AQUECIMENTO; i++) {
            esperar(chamada.get(), HttpStatus.OK);
        }
        List<Long> tempos = new ArrayList<>();
        for (int i = 0; i < REPETICOES; i++) {
            long inicio = System.nanoTime();
            ResponseEntity<String> resposta = chamada.get();
            tempos.add((System.nanoTime() - inicio) / 1_000_000L);
            esperar(resposta, HttpStatus.OK);
        }
        Collections.sort(tempos);
        medicoes.add(new Medicao(cenario, tempos.get(tempos.size() / 2), tempos.getLast(), meta));
    }

    /** A contagem do menu fica 15 s em cache por replica: o que importa e a consulta fria, medida no banco. */
    private void medirContagemSemCache() {
        List<Long> tempos = new ArrayList<>();
        for (int i = 0; i < REPETICOES; i++) {
            long inicio = System.nanoTime();
            jdbc.queryForMap("SELECT count(*) AS total, count(*) FILTER (WHERE ativo) AS ativos FROM produto "
                    + "WHERE excluido_em IS NULL");
            tempos.add((System.nanoTime() - inicio) / 1_000_000L);
        }
        Collections.sort(tempos);
        medicoes.add(new Medicao("contagem (consulta fria, sem o cache de 15 s)", tempos.get(tempos.size() / 2),
                tempos.getLast(), META_LISTA_MS));
    }

    private void registrarPlanos(String cursorDoMeio) {
        Map<String, Object> meio = jdbc.queryForMap(
                "SELECT id::text AS id, nome_ordem FROM produto WHERE excluido_em IS NULL ORDER BY nome_ordem, id "
                        + "OFFSET ? LIMIT 1", PRODUTOS_NA_MASSA / 2);
        assertThat(cursorDoMeio).isNotBlank();
        planos.put("1a pagina por nome", SELECT_DA_LISTA + " ORDER BY p.nome_ordem, p.id LIMIT 51");
        planos.put("pagina no meio", SELECT_DA_LISTA + " AND (p.nome_ordem, p.id) > ('" + meio.get("nome_ordem") + "', '"
                + meio.get("id") + "') ORDER BY p.nome_ordem, p.id LIMIT 51");
        planos.put("busca da tela, 1 termo", SELECT_DA_LISTA
                + " AND p.busca LIKE '%furadeira%' ORDER BY p.nome_ordem, p.id LIMIT 51");
        planos.put("busca da tela, 2 termos", SELECT_DA_LISTA
                + " AND p.busca LIKE '%furadeira%' AND p.busca LIKE '%impacto%' ORDER BY p.nome_ordem, p.id LIMIT 51");
        planos.put("busca da IA, fase 1 (todos os termos)", buscaDaIa(true));
        planos.put("busca da IA, fase 2 (qualquer termo, teto 2000)", buscaDaIa(false));
        planos.put("contagem", "SELECT count(*) AS total, count(*) FILTER (WHERE ativo) AS ativos FROM produto "
                + "WHERE excluido_em IS NULL");
        planos.put("sincronizacao, retrato de 500", """
                SELECT p.id, p.nome, p.codigo, p.valores::text, p.ativo, p.excluido_em IS NOT NULL, i.miniaturas->>'g',
                       p.atualizado_em
                  FROM produto p LEFT JOIN produto_imagem i ON i.id = p.imagem_principal_id AND i.status = 'PRONTA'
                 WHERE (p.atualizado_em, p.id) > ('1970-01-01Z', '00000000-0000-0000-0000-000000000000')
                   AND p.ativo AND p.excluido_em IS NULL
                 ORDER BY p.atualizado_em, p.id LIMIT 501""");
        planos.replaceAll((nome, sql) -> String.join("\n",
                jdbc.queryForList("EXPLAIN (ANALYZE, BUFFERS) " + sql, String.class)));
    }

    /** Espelho do SQL de {@code ConsultasDaIaJdbc} para os termos da pergunta: furadeira, impacto, sem, fio. */
    private static String buscaDaIa(boolean todosOsTermos) {
        List<String> termos = List.of("furadeira", "impacto", "sem", "fio");
        String pergunta = "upper('" + PERGUNTA_DA_IA.replace("'", "''") + "')";
        String todos = juntar(termos, "p.busca LIKE '%%%s%%'", " AND ");
        String algum = juntar(termos, "p.busca LIKE '%%%s%%'", " OR ");
        return "WITH c AS (SELECT p.id, p.nome_ordem, p.codigo, p.busca, p.imagem_principal_id FROM produto p"
                + " WHERE p.ativo AND p.excluido_em IS NULL AND ((" + (todosOsTermos ? todos : algum)
                + ") OR (p.codigo IS NOT NULL AND upper(p.codigo) = " + pergunta + "))"
                + (todosOsTermos ? "" : " LIMIT 2000") + "),"
                + " r AS (SELECT c.id, c.nome_ordem, c.busca, c.imagem_principal_id,"
                + " (c.codigo IS NOT NULL AND upper(c.codigo) = " + pergunta + ") AS codigo_exato FROM c"
                + " ORDER BY codigo_exato DESC, (" + juntar(termos, "(c.busca LIKE '%%%s%%')::int", " + ")
                + ") DESC, c.nome_ordem, c.id LIMIT 100)"
                + " SELECT p.id, p.nome, p.codigo, p.valores::text, i.miniaturas->>'g', ("
                + juntar(termos, "word_similarity('%s', r.busca)", " + ") + ")"
                + " + CASE WHEN r.codigo_exato THEN 1.0 ELSE 0 END"
                + " + CASE WHEN " + juntar(termos, "r.busca LIKE '%%%s%%'", " AND ") + " THEN 0.3 ELSE 0 END AS relevancia"
                + " FROM r JOIN produto p ON p.id = r.id"
                + " LEFT JOIN produto_imagem i ON i.id = r.imagem_principal_id AND i.status = 'PRONTA'"
                + " ORDER BY relevancia DESC, r.nome_ordem, r.id LIMIT 10";
    }

    private static String juntar(List<String> termos, String modelo, String separador) {
        return String.join(separador, termos.stream().map(modelo::formatted).toList());
    }

    private void gravar(long cargaEmSegundos) throws IOException {
        if (!Files.isDirectory(ARQUIVO_DE_MEDICOES.getParent())) {
            return;
        }
        StringBuilder md = new StringBuilder()
                .append("# E258 — medições do catálogo de produtos (`MassaDeProdutosIT`)\n\n")
                .append("Gerado pelo teste em ").append(LocalDate.now()).append(". Massa: ")
                .append(PRODUTOS_NA_MASSA).append(" produtos (90% ativos), 50 colunas ativas (5 padrão + 45), ")
                .append("`generate_series` só no teste; carga + `VACUUM ANALYZE` em ").append(cargaEmSegundos)
                .append(" s. Postgres 15 em Testcontainers (pool de 2 conexões), máquina de desenvolvimento.\n\n")
                .append("Tempos de ponta a ponta pela API (HTTP + JSON + banco), ").append(REPETICOES)
                .append(" repetições após ").append(AQUECIMENTO).append(" de aquecimento. A asserção é ")
                .append("`mediana < meta × ").append(FOLGA_DE_CI).append("` (folga para CI compartilhado).\n\n")
                .append("| Cenário | Mediana (ms) | Máximo (ms) | Meta (ms) |\n|---|---:|---:|---:|\n");
        medicoes.forEach(m -> md.append("| ").append(m.cenario()).append(" | ").append(m.mediana()).append(" | ")
                .append(m.maximo()).append(" | ").append(m.meta()).append(" |\n"));
        md.append("\n## Planos (`EXPLAIN (ANALYZE, BUFFERS)`)\n\nConsultas equivalentes às dos adaptadores JDBC, ")
                .append("com os valores literais.\n");
        planos.forEach((nome, plano) -> md.append("\n### ").append(nome).append("\n\n```\n").append(plano)
                .append("\n```\n"));
        Files.writeString(ARQUIVO_DE_MEDICOES, md.toString(), StandardCharsets.UTF_8);
    }
}
