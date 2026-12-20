package com.synapse.crm.app.catalogo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doCallRealMethod;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import com.fasterxml.jackson.databind.JsonNode;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.synapse.crm.app.seguranca.ApoioAutenticacao;

/** Importacao pelas rotas (desenho, secao 5), com o job chamado como o agendador chamaria. */
class ImportacaoDePlanilhaIT extends ApoioPlanilhasIT {

    @Test
    @DisplayName("fluxo completo xlsx: analise sugere, previa mostra erros por celula, job grava e recusadas.csv sai")
    void fluxoCompleto() {
        // a tela cria a coluna nova (POST /colunas da frente A) antes de mapear para ela
        jdbc.update("INSERT INTO produto_coluna (chave, rotulo, tipo, ordem) VALUES ('cor_it', 'Cor', 'TEXTO', 60)");
        byte[] planilha = xlsx(List.of(
                List.of("Produto", "SKU", "Valor", "Cor", "Ignorada"),
                List.of("Vidro 8mm", "VT-8", "R$ 189,90", "Azul", "x"),
                List.of("Box", "BX-1", "abc", "Verde", ""),
                List.of("Espelho", "vt-8", "10", "", ""),
                Arrays.asList(null, "SEM-NOME", "1")));

        ResponseEntity<String> enviada = enviar(gestor, planilha, "Produtos da loja.xlsx");
        assertThat(enviada.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        JsonNode criada = ler(enviada);
        UUID id = UUID.fromString(criada.path("id").asText());
        assertThat(criada.path("status").asText()).isEqualTo("ENVIADA");
        assertThat(criada.path("fonte").asText()).isEqualTo("XLSX");
        assertThat(criada.path("abas").get(0).asText()).isEqualTo("Produtos");
        assertThat(enviada.getHeaders().getLocation()).hasToString(IMPORTACOES + "/" + id);

        JsonNode analise = ler(post(gestor, IMPORTACOES + "/" + id + "/analise", Map.of()));
        assertThat(analise.path("cabecalho")).hasSize(5);
        assertThat(analise.path("amostra")).hasSize(4);
        assertThat(analise.path("tiposSugeridos")).hasSize(5);
        assertThat(analise.path("tiposSugeridos").get(2).asText()).isEqualTo("TEXTO");
        assertThat(analise.path("sugestao").toString()).contains("{\"indice\":0,\"coluna\":\"nome\"}",
                "{\"indice\":1,\"coluna\":\"codigo\"}", "{\"indice\":2,\"coluna\":\"preco\"}",
                "{\"indice\":3,\"coluna\":\"cor_it\"}");

        List<Map<String, Object>> mapeamento = List.of(destino(0, "nome"), destino(1, "codigo"), destino(2, "preco"),
                destino(3, "cor_it"));
        ResponseEntity<String> previa = post(gestor, IMPORTACOES + "/" + id + "/previa",
                Map.of("mapeamento", mapeamento, "modo", "ADICIONAR"));
        assertThat(previa.getStatusCode()).as(previa.getBody()).isEqualTo(HttpStatus.OK);
        JsonNode linhas = ler(previa).path("linhas");
        assertThat(linhas).hasSize(4);
        assertThat(linhas.get(0).path("linha").asInt()).isEqualTo(2);
        assertThat(linhas.get(0).path("celulas").get(0).asText()).isEqualTo("Vidro 8mm");
        assertThat(linhas.get(0).path("erros")).isEmpty();
        assertThat(linhas.get(1).path("erros").get(0).path("indice").asInt()).isEqualTo(2);
        assertThat(linhas.get(1).path("erros").get(0).path("coluna").asText()).isEqualTo("preco");
        assertThat(linhas.get(2).path("erros").get(0).path("motivo").asText()).isEqualTo("repetido no arquivo");
        assertThat(linhas.get(3).path("erros").get(0).path("coluna").asText()).isEqualTo("nome");

        processar(id);
        assertThat(ler(get(gestor, IMPORTACOES + "/ativa")).path("id").asText()).isEqualTo(id.toString());

        JsonNode fim = rodarAteTerminar(id, 3);
        assertThat(fim.path("status").asText()).isEqualTo("CONCLUIDA");
        assertThat(fim.path("total").asInt()).isEqualTo(4);
        assertThat(fim.path("processadas").asInt()).isEqualTo(4);
        assertThat(fim.path("criadas").asInt()).isEqualTo(1);
        assertThat(fim.path("recusadas").asInt()).isEqualTo(3);
        assertThat(fim.path("erros")).hasSize(3);
        assertThat(fim.path("erros").get(0).path("linha").asInt()).isEqualTo(3);
        assertThat(fim.path("erros").get(0).path("motivo").asText()).startsWith("Preço:");

        Map<String, Object> gravado = jdbc.queryForMap("SELECT p.nome, p.codigo, p.valores::text AS valores, p.origem,"
                + " p.busca, p.versao_busca = e.versao_busca AS busca_atual, p.importacao_linha, p.criado_por"
                + " FROM produto p, catalogo_estado e");
        assertThat(gravado).containsEntry("nome", "Vidro 8mm").containsEntry("codigo", "VT-8")
                .containsEntry("origem", "IMPORTACAO").containsEntry("busca_atual", true)
                .containsEntry("importacao_linha", 2);
        assertThat(gravado.get("criado_por")).isNotNull();
        assertThat((String) gravado.get("valores")).contains("\"cor_it\": \"Azul\"", "\"preco\": 189.90");
        assertThat((String) gravado.get("busca")).contains("vidro 8mm");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto_evento WHERE tipo = 'CRIADO'"
                + " AND origem = 'IMPORTACAO' AND importacao_id = ?", Integer.class, id)).isEqualTo(1);

        ResponseEntity<byte[]> csv = baixar(gestor, IMPORTACOES + "/" + id + "/recusadas.csv");
        assertThat(csv.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(csv.getHeaders().getContentType().toString()).startsWith("text/csv");
        assertThat(csv.getHeaders().getContentDisposition().getFilename()).isEqualTo("recusadas.csv");
        String texto = new String(csv.getBody(), StandardCharsets.UTF_8);
        assertThat(texto).startsWith("\uFEFF\"Linha\";\"Motivo\";\"Produto\";\"SKU\";\"Valor\";\"Cor\";\"Ignorada\"\r\n");
        assertThat(texto.split("\r\n")).hasSize(4);
        assertThat(texto).contains("\"3\";\"Preço:", "\"Box\";\"BX-1\";\"abc\"");

        assertThat(get(gestor, IMPORTACOES + "/ativa").getStatusCode()).isEqualTo(HttpStatus.NO_CONTENT);
        assertThat(armazenamento.chaves()).noneMatch(c -> c.startsWith("importacoes/" + id));
    }

    @Test
    @DisplayName("ATUALIZAR_POR_CODIGO por csv: atualiza pelo codigo sem apagar valor de celula vazia e cria o novo")
    void atualizarPorCodigo() {
        UUID existente = produto("Vidro antigo", "VT-1", Map.of("preco", 10), true);
        byte[] csv = "Nome;Código;Preço\r\nVidro novo;vt-1;\r\nNovo;NV-1;5,00\r\n".getBytes(StandardCharsets.UTF_8);

        UUID id = prepararImportacao(csv, "lista.csv",
                List.of(destino(0, "nome"), destino(1, "codigo"), destino(2, "preco")), "ATUALIZAR_POR_CODIGO");
        processar(id);
        JsonNode fim = rodarAteTerminar(id, 3);

        assertThat(fim.path("atualizadas").asInt()).isEqualTo(1);
        assertThat(fim.path("criadas").asInt()).isEqualTo(1);
        Map<String, Object> atualizado = jdbc.queryForMap(
                "SELECT nome, valores::text AS valores, versao FROM produto WHERE id = ?", existente);
        assertThat(atualizado).containsEntry("nome", "Vidro novo").containsEntry("versao", 1);
        assertThat((String) atualizado.get("valores")).contains("\"preco\": 10");
        assertThat(jdbc.queryForObject("SELECT alteracoes::text FROM produto_evento WHERE produto_id = ?"
                + " AND tipo = 'ALTERADO'", String.class, existente)).contains("\"nome\"", "Vidro antigo", "Vidro novo");
    }

    @Test
    @DisplayName("ADICIONAR com codigo ja cadastrado recusa a linha")
    void adicionarRecusaCodigoEmUso() {
        produto("Vidro", "VT-1", Map.of(), true);
        byte[] csv = "nome,codigo\nOutro vidro,VT-1\n".getBytes(StandardCharsets.UTF_8);

        UUID id = prepararImportacao(csv, "lista.csv", List.of(destino(0, "nome"), destino(1, "codigo")), "ADICIONAR");
        processar(id);
        JsonNode fim = rodarAteTerminar(id, 3);

        assertThat(fim.path("recusadas").asInt()).isEqualTo(1);
        assertThat(fim.path("erros").get(0).path("motivo").asText()).isEqualTo("Código: já cadastrado");
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("falha no meio: o lote desfeito volta na rodada seguinte, do checkpoint, sem duplicar")
    void retomadaAposFalha() {
        UUID id = prepararImportacao(xlsx(produtos(1_200)), "grande.xlsx",
                List.of(destino(0, "nome"), destino(1, "codigo")), "ADICIONAR");
        processar(id);
        doCallRealMethod().doThrow(new IllegalStateException("queda simulada")).doCallRealMethod()
                .when(produtosDaImportacao).inserir(anyList());

        agendador.processarImportacao();

        Map<String, Object> parcial = jdbc.queryForMap("SELECT status, linha_checkpoint, criadas, lease_ate > now()"
                + " AS adiada FROM produto_importacao WHERE id = ?", id);
        assertThat(parcial).containsEntry("status", "PROCESSANDO").containsEntry("linha_checkpoint", 501)
                .containsEntry("criadas", 500).containsEntry("adiada", true);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto", Integer.class)).isEqualTo(500);

        agendador.processarImportacao();
        assertThat(jdbc.queryForObject("SELECT linha_checkpoint FROM produto_importacao WHERE id = ?", Integer.class,
                id)).as("lease adiado: ninguem retoma antes da espera").isEqualTo(501);

        jdbc.update("UPDATE produto_importacao SET lease_ate = now() - interval '1 second' WHERE id = ?", id);
        JsonNode fim = rodarAteTerminar(id, 3);

        assertThat(fim.path("status").asText()).isEqualTo("CONCLUIDA");
        assertThat(fim.path("criadas").asInt()).isEqualTo(1_200);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto", Integer.class)).isEqualTo(1_200);
        assertThat(jdbc.queryForObject("SELECT count(DISTINCT importacao_linha) FROM produto", Integer.class))
                .isEqualTo(1_200);
    }

    @Test
    @DisplayName("reprocessar o mesmo job do zero nao duplica produto, evento nem recusa")
    void idempotencia() {
        List<List<Object>> linhas = new ArrayList<>(produtos(700));
        linhas.add(List.of("", "SEM-NOME"));
        byte[] planilha = xlsx(linhas);
        UUID id = prepararImportacao(planilha, "lista.xlsx", List.of(destino(0, "nome"), destino(1, "codigo")),
                "ADICIONAR");
        processar(id);
        rodarAteTerminar(id, 3);
        String objeto = jdbc.queryForObject("SELECT objeto FROM produto_importacao WHERE id = ?", String.class, id);

        // simula a mesma importacao rodando de novo do inicio (ex.: checkpoint perdido)
        armazenamento.guardar(objeto, planilha, "application/octet-stream");
        jdbc.update("UPDATE produto_importacao SET status = 'PROCESSANDO', linha_checkpoint = 0, processadas = 0,"
                + " criadas = 0, atualizadas = 0, recusadas = 0, lease_ate = NULL, concluida_em = NULL WHERE id = ?", id);
        JsonNode fim = rodarAteTerminar(id, 3);

        assertThat(fim.path("status").asText()).isEqualTo("CONCLUIDA");
        assertThat(fim.path("criadas").asInt()).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto", Integer.class)).isEqualTo(700);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto_evento", Integer.class)).isEqualTo(700);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto_importacao_recusa", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("cancelar: para no fim do lote, o ja gravado fica e o status vira CANCELADA")
    void cancelamento() {
        UUID id = prepararImportacao(xlsx(produtos(1_200)), "grande.xlsx",
                List.of(destino(0, "nome"), destino(1, "codigo")), "ADICIONAR");
        processar(id);
        doAnswer(chamada -> {
            Object resultado = chamada.callRealMethod();
            ResponseEntity<String> cancelada = post(gestor, IMPORTACOES + "/" + id + "/cancelar", Map.of());
            assertThat(ler(cancelada).path("cancelamentoSolicitado").asBoolean()).isTrue();
            return resultado;
        }).when(produtosDaImportacao).inserir(anyList());

        JsonNode fim = rodarAteTerminar(id, 3);

        assertThat(fim.path("status").asText()).isEqualTo("CANCELADA");
        assertThat(fim.path("criadas").asInt()).isEqualTo(500);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM produto", Integer.class)).isEqualTo(500);
    }

    @Test
    @DisplayName("cancelar antes de processar encerra na hora")
    void cancelarAntesDeProcessar() {
        ResponseEntity<String> enviada = enviar(gestor, "nome\nVidro\n".getBytes(StandardCharsets.UTF_8), "a.csv");
        UUID id = UUID.fromString(ler(enviada).path("id").asText());

        JsonNode cancelada = ler(post(gestor, IMPORTACOES + "/" + id + "/cancelar", Map.of()));

        assertThat(cancelada.path("status").asText()).isEqualTo("CANCELADA");
    }

    @Test
    @DisplayName("uma importacao por vez: a segunda recebe 409 IMPORTACAO_EM_ANDAMENTO")
    void umaPorVez() {
        byte[] csv = "nome\nVidro\n".getBytes(StandardCharsets.UTF_8);
        UUID primeira = prepararImportacao(csv, "a.csv", List.of(destino(0, "nome")), "ADICIONAR");
        UUID segunda = prepararImportacao(csv, "b.csv", List.of(destino(0, "nome")), "ADICIONAR");
        processar(primeira);

        ResponseEntity<String> resposta = post(gestor, IMPORTACOES + "/" + segunda + "/processar", Map.of());

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(ler(resposta).path("codigo").asText()).isEqualTo("CATALOGO_IMPORTACAO_EM_ANDAMENTO");
        assertThat(ler(resposta).path("detail").asText()).contains("Aguarde terminar");
    }

    @Test
    @DisplayName("arquivo que nao e planilha: 415; planilha com macro (.xlsm) tambem")
    void tipoDeArquivo() {
        ResponseEntity<String> exe = enviar(gestor, new byte[] {0x4D, 0x5A, 0, 0, 1}, "produtos.csv");
        assertThat(exe.getStatusCode()).isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        ResponseEntity<String> xlsm = enviar(gestor, xlsx(List.of(List.of("nome"))), "produtos.xlsm");
        assertThat(xlsm.getStatusCode()).isEqualTo(HttpStatus.UNSUPPORTED_MEDIA_TYPE);
        assertThat(ler(xlsm).path("codigo").asText()).isEqualTo("CATALOGO_TIPO_DE_ARQUIVO");
    }

    @Test
    @DisplayName("previa sem nome mapeado: 400 com o problema do mapeamento")
    void mapeamentoInvalido() {
        ResponseEntity<String> enviada = enviar(gestor, "nome;codigo\nVidro;V\n".getBytes(StandardCharsets.UTF_8),
                "a.csv");
        UUID id = UUID.fromString(ler(enviada).path("id").asText());
        post(gestor, IMPORTACOES + "/" + id + "/analise", Map.of());

        ResponseEntity<String> previa = post(gestor, IMPORTACOES + "/" + id + "/previa",
                Map.of("mapeamento", List.of(destino(1, "codigo")), "modo", "ADICIONAR"));

        assertThat(previa.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(ler(previa).path("erros").toString()).contains("nome");
    }

    @Test
    @DisplayName("flag desligada: 404; atendente: 403")
    void flagEPermissao() {
        String atendente = token(ApoioAutenticacao.EMAIL_ANA, ApoioAutenticacao.SENHA_ATENDENTE);
        byte[] csv = "nome\nVidro\n".getBytes(StandardCharsets.UTF_8);

        assertThat(enviar(atendente, csv, "a.csv").getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(get(atendente, IMPORTACOES + "/ativa").getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(post(atendente, IMPORTACOES + "/google-sheets", Map.of("url", "https://docs.google.com/x"))
                .getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);

        flag(false);
        assertThat(enviar(gestor, csv, "a.csv").getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(get(atendente, IMPORTACOES + "/ativa").getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    @DisplayName("google sheets: link fora do padrao e recusado sem nenhuma chamada externa")
    void googleSheetsLinkInvalido() {
        ResponseEntity<String> resposta = post(gestor, IMPORTACOES + "/google-sheets",
                Map.of("url", "https://evil.example/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz"));

        assertThat(resposta.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(ler(resposta).path("codigo").asText()).isEqualTo("CATALOGO_LINK_INVALIDO");
    }

    static List<List<Object>> produtos(int quantidade) {
        List<List<Object>> linhas = new ArrayList<>();
        linhas.add(List.of("Nome", "Código"));
        for (int i = 1; i <= quantidade; i++) {
            linhas.add(List.of("Produto " + i, "P-" + i));
        }
        return linhas;
    }
}
